#!/usr/bin/env node
/**
 * iOS unsigned IPA 远程构建助手（一键：推送 → 云端编译 → 下载 IPA → 删仓库）
 *
 * 用法：
 *   node scripts/ios-build-remote.mjs --repo hst-app [--keep] [--public] [--env primary|secondary]
 *
 * 环境变量：
 *   GITHUB_TOKEN   必需。Fine-grained PAT 需要这些权限：
 *                    - Contents: Read and write
 *                    - Actions: Read and write
 *                    - Administration: Read and write（仅用于删仓库）
 *
 * 流程：
 *   1. 创建（或复用）GitHub 仓库 —— 默认 **私有**
 *   2. git push 当前代码
 *   3. 触发 workflow_dispatch
 *   4. 轮询构建状态
 *   5. 下载 artifact，解出 .ipa 到 release/ios-ipa/<env>/
 *   6. **删除 GitHub 仓库**（--keep 可跳过）
 *
 * ⚠️ 第 6 步必须在第 5 步之后：删仓库会连同 artifact 一起删掉。
 *
 * ⭐⭐ **两套后端环境**（2026-11-24）：
 *   `--env primary`   → 第一套 `https://api.oqmpgz.cn`
 *   `--env secondary` → 第二套 `https://api.hoor8.cn`
 *   产物分别落到 `release/ios-ipa/primary/` 与 `release/ios-ipa/secondary/`。
 */
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const API = 'https://api.github.com';

const args = process.argv.slice(2);
function arg(name) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}
const hasFlag = (name) => args.includes(name);

const REPO = arg('--repo') || 'hst-app';
const KEEP = hasFlag('--keep');
const IS_PUBLIC = hasFlag('--public');
const WORKFLOW = 'build-ios-unsigned.yml';
const TOKEN = process.env.GITHUB_TOKEN;

/**
 * ⭐⭐ **后端环境**（2026-11-24 两套环境）。
 *
 * - `primary`   → 第一套 `https://api.oqmpgz.cn`
 * - `secondary` → 第二套 `https://api.hoor8.cn`
 *
 * ⇒ 决定两件事：① `src/api/config.ts` 的 `ACTIVE_ENV`；② 产物输出子目录。
 */
const ENV_KEY = arg('--env') || 'primary';
if (!['primary', 'secondary'].includes(ENV_KEY)) {
  console.error(`❌ --env 只能是 primary 或 secondary（收到：${ENV_KEY}）`);
  process.exit(1);
}
/** 环境中文名（用于日志） */
const ENV_LABEL = ENV_KEY === 'primary' ? '第一套' : '第二套';

if (!TOKEN) {
  console.error('❌ 缺少环境变量 GITHUB_TOKEN');
  console.error('   PowerShell: $env:GITHUB_TOKEN = "github_pat_xxx"');
  process.exit(1);
}

/** ⭐ 产物按环境分目录：`release/ios-ipa/<env>/` */
const OUT_DIR = path.join(ROOT, 'release', 'ios-ipa', ENV_KEY);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * 走 `node:https` 而非全局 `fetch`：
 * Node 24 + undici 在 Windows 上退出时会回收 keep-alive socket，
 * 触发 libuv 断言崩溃（Assertion failed: !(handle->flags & UV_HANDLE_CLOSING)）。
 * `node:https` + `Connection: close` 无此问题。
 *
 * ⚠️ **2026-11-22** —— 强制 **TLS 1.2**。
 * 本机（Windows + 杀软/防火墙）会拦截 TLS 1.3 握手：
 *   node 默认协商 → `Client network socket disconnected before secure TLS connection was established`
 *   强制 TLSv1.2 → 握手成功（`ECDHE-ECDSA-AES128-GCM-SHA256`）
 * 而 PowerShell 的 `Invoke-WebRequest`（走 .NET TLS1.2/1.3 混合栈）不受影响。
 */
function request(url, { method = 'GET', headers = {}, body, redirect = 0 } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const payload = body ? Buffer.from(body) : null;
    const req = https.request(
      {
        hostname: u.hostname,
        path: u.pathname + u.search,
        method,
        minVersion: 'TLSv1.2',
        maxVersion: 'TLSv1.2',
        headers: {
          ...headers,
          Connection: 'close',
          ...(payload ? { 'Content-Length': payload.length } : {}),
        },
      },
      (res) => {
        // 跟随重定向（artifact 下载会 302 到 Azure blob 存储）
        if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
          res.resume(); // 丢弃当前响应体
          if (redirect >= 5) return reject(new Error(`重定向次数过多：${url}`));
          const next = new URL(res.headers.location, url).toString();
          // 跨域跳转（如 S3/Azure）时不要带上 GitHub 的 Authorization 头
          const isSameHost = new URL(next).hostname === u.hostname;
          return resolve(request(next, {
            method: 'GET',
            headers: isSameHost ? headers : {},
            redirect: redirect + 1,
          }));
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
        res.on('error', reject);
      }
    );
    req.on('error', reject);
    req.setTimeout(30000, () => req.destroy(new Error('请求超时（30s）')));
    if (payload) req.write(payload);
    req.end();
  });
}

/**
 * 带重试的 HTTP 请求。
 *
 * ⚠️ **2026-11-22** —— 本机到 `api.github.com`（20.205.243.168:443）**连接不稳定**：
 *   间歇性 `connect ETIMEDOUT`。
 * 而 PowerShell 的 `Invoke-WebRequest` 同一时刻稳定 200
 * ⇒ 说明是 node 的 socket 建连问题（不是网络完全不通）。
 *
 * ⇒ 这里加**指数退避重试**（默认 4 次：1s / 2s / 4s / 8s）。
 */
async function requestRetry(url, opts = {}, { retries = 4 } = {}) {
  let lastErr;
  for (let i = 0; i < retries; i++) {
    try {
      return await request(url, opts);
    } catch (e) {
      lastErr = e;
      if (i < retries - 1) {
        const wait = 1000 * 2 ** i;
        console.log(`   （网络抖动，${wait / 1000}s 后重试 ${i + 1}/${retries}：${e.message}）`);
        await new Promise((r) => setTimeout(r, wait));
      }
    }
  }
  throw lastErr;
}

async function api(endpoint, { method = 'GET', body, raw = false } = {}) {
  const res = await requestRetry(`${API}${endpoint}`, {
    method,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'hst-ios-builder',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (raw) {
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`${method} ${endpoint} → HTTP ${res.status}: ${res.body.toString().slice(0, 200)}`);
    }
    return res.body;
  }

  const text = res.body.toString('utf8');
  const json = text ? JSON.parse(text) : null;
  if (res.status < 200 || res.status >= 300) {
    const msg = json?.message || text || '未知错误';
    throw new Error(`${method} ${endpoint} → HTTP ${res.status}: ${msg}`);
  }
  return json;
}

/** 拿到当前 GitHub 用户名 */
async function getUser() {
  const me = await api('/user');
  return me.login;
}

/** 仓库是否已存在 */
async function repoExists(owner, repo) {
  try {
    await api(`/repos/${owner}/${repo}`);
    return true;
  } catch (e) {
    if (/HTTP 404/.test(e.message)) return false;
    throw e;
  }
}

function git(...gitArgs) {
  return execFileSync('git', gitArgs, { cwd: ROOT, encoding: 'utf8' }).trim();
}

/** 读取 remote url；不存在时返回空串（`git remote get-url` 会以非 0 退出） */
function gitRemoteUrl(name = 'origin') {
  try {
    return execFileSync('git', ['remote', 'get-url', name], {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

async function main() {
  const owner = await getUser();
  console.log(`👤 GitHub 账号：${owner}`);
  console.log(`🌐 后端环境：${ENV_LABEL}（${ENV_KEY}）`);

  // ---------- 0. 切换后端环境 ----------
  /**
   * ⭐⭐ **2026-11-24 两套环境** —— 打包前把 `src/api/config.ts` 的
   *   `ACTIVE_ENV` 改成目标环境（`primary` / `secondary`）。
   *
   * ⚠️ 只改 `ACTIVE_ENV` 一行 ⇒ `API_BASE` / `SOCKET_HOST` / `APK_DOWNLOAD_URL`
   *   三个常量自动跟着变。
   */
  const configPath = path.join(ROOT, 'src', 'api', 'config.ts');
  const configSrc = fs.readFileSync(configPath, 'utf8');
  const envRe = /export const ACTIVE_ENV: ApiEnvKey = '(primary|secondary)'/;
  if (!envRe.test(configSrc)) {
    throw new Error('src/api/config.ts 里找不到 `export const ACTIVE_ENV: ApiEnvKey = ...`');
  }
  const currentEnv = configSrc.match(envRe)[1];
  if (currentEnv !== ENV_KEY) {
    const patched = configSrc.replace(
      envRe,
      `export const ACTIVE_ENV: ApiEnvKey = '${ENV_KEY}'`,
    );
    fs.writeFileSync(configPath, patched, 'utf8');
    console.log(`   🔀 已切换 ACTIVE_ENV：${currentEnv} → ${ENV_KEY}`);
  } else {
    console.log(`   ✔ ACTIVE_ENV 已是 ${ENV_KEY}，无需改动`);
  }

  // ---------- 1. 仓库 ----------
  const exists = await repoExists(owner, REPO);
  if (!exists) {
    console.log(`📦 创建仓库 ${owner}/${REPO}（${IS_PUBLIC ? '公开' : '私有'}）…`);
    await api('/user/repos', {
      method: 'POST',
      body: {
        name: REPO,
        private: !IS_PUBLIC,
        description: '华盛通 iOS unsigned IPA build',
        auto_init: false,
      },
    });
    // 新仓库默认分支可能不是 master，等 GitHub 初始化
    await sleep(1500);
  } else {
    console.log(`✔ 仓库已存在：${owner}/${REPO}`);
  }

  // ⚠️ 必须用仓库的 **默认分支**。
  // GitHub 新建仓库的默认分支是 `main`（不是 master）；
  // 推到别的分支上，GitHub Actions 不会索引那个分支的 workflow，
  // workflow_dispatch 会一直 404。
  const repoInfo = await api(`/repos/${owner}/${REPO}`);
  const BRANCH = repoInfo.default_branch || 'main';
  console.log(`   默认分支：${BRANCH}`);

  // ---------- 2. 推送 ----------
  const remoteUrl = `https://github.com/${owner}/${REPO}.git`;
  const currentRemote = gitRemoteUrl('origin');
  if (!currentRemote.includes(`${owner}/${REPO}`)) {
    if (currentRemote) git('remote', 'set-url', 'origin', remoteUrl);
    else git('remote', 'add', 'origin', remoteUrl);
  }
  // 避免把 PAT 写进 .git/config
  git('config', '--local', `http.https://github.com/.extraheader`,
      `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${TOKEN}`).toString('base64')}`);
  // Windows Git(schannel) 与 GitHub 的 HTTP/2 协商偶发断连："server closed abruptly"
  git('config', '--local', 'http.version', 'HTTP/1.1');
  git('config', '--local', 'http.postBuffer', '524288000');
  git('config', '--local', 'http.sslVerify', 'true');

  console.log('📤 提交并推送代码…');
  git('add', '-A');
  try {
    git('commit', '-m', `chore: build unsigned ipa (${new Date().toISOString()})`);
  } catch {
    console.log('   （无新增改动，跳过 commit）');
  }
  let pushed = false;
  let pushErr = '';
  for (let i = 0; i < 4; i++) {
    try {
      git('push', '--force', '-u', 'origin', `HEAD:${BRANCH}`);
      pushed = true;
      break;
    } catch (e) {
      pushErr = e.message;
      console.log(`   推送重试 ${i + 1}/4…`);
      await sleep(5000);
    }
  }
  if (!pushed) throw new Error(`推送失败：${pushErr}`);

  // 推送完成，立刻把 token 从 .git/config 抹掉（避免明文残留）
  try {
    git('config', '--local', '--unset', 'http.https://github.com/.extraheader');
  } catch { /* 本来就没有 */ }

  // ---------- 2.5 停用无关的 CI workflow ----------
  // 远端仓库里的 ci.yml 每次 push 都会跑一遍（lint + 双端 export），
  // 在私有仓库上消耗额度，还会跟 macOS 抢 runner 配额。
  // iOS 构建用不到它，直接停用。
  // ⚠️ 只停 ci.yml，不要碰另一个构建 workflow —— 双端并行构建时
  // 共用同一仓库，停掉对方会导致对方 dispatch 报 422（2026-11-17 实测踩坑）。
  try {
    const wfs = await api(`/repos/${owner}/${REPO}/actions/workflows`);
    for (const wf of wfs.workflows || []) {
      if (wf.path !== '.github/workflows/ci.yml') continue;
      try {
        await api(`/repos/${owner}/${REPO}/actions/workflows/${wf.id}/disable`, { method: 'PUT' });
        console.log(`   已停用无关 workflow：${wf.name}`);
      } catch { /* 权限不足就算了，不影响构建 */ }
    }
  } catch { /* 忽略 */ }

  // ---------- 3. 触发 ----------
  console.log('🚀 触发 workflow_dispatch…');
  let triggered = false;
  let lastErr = '';
  for (let i = 0; i < 8; i++) {
    try {
      await api(`/repos/${owner}/${REPO}/actions/workflows/${WORKFLOW}/dispatches`, {
        method: 'POST',
        body: { ref: BRANCH },
      });
      triggered = true;
      break;
    } catch (e) {
      // 新仓库的 workflow 还没被 GitHub 索引，需要等一会儿
      lastErr = e.message;
      console.log(`   重试 ${i + 1}/8：${e.message}`);
      await sleep(6000);
    }
  }
  if (!triggered) {
    throw new Error(`触发 workflow 失败：${lastErr}\n   请到 ${remoteUrl.replace('.git', '')}/actions 手动确认 workflow 是否已启用。`);
  }

  // ---------- 4. 轮询 ----------
  console.log('⏳ 等待构建（约 15-25 分钟）…');
  let runId = null;
  const deadline = Date.now() + 45 * 60 * 1000;

  while (Date.now() < deadline) {
    await sleep(20000);
    // 网络抖动（DNS/连接重置）不该让整个流程挂掉，重试几轮
    let runs = null;
    for (let i = 0; i < 5; i++) {
      try {
        runs = await api(
          `/repos/${owner}/${REPO}/actions/workflows/${WORKFLOW}/runs?per_page=5`
        );
        break;
      } catch (e) {
        console.log(`   （轮询重试 ${i + 1}/5：${e.message.slice(0, 60)}）`);
        await sleep(8000);
      }
    }
    if (!runs) continue;
    const run = runs.workflow_runs?.[0];
    if (!run) continue;
    if (runId !== run.id) {
      runId = run.id;
      console.log(`   run #${run.id}  状态：${run.status} / ${run.conclusion || '—'}`);
    }
    if (run.status === 'completed') {
      if (run.conclusion !== 'success') {
        console.log(`   ⚠️ 构建结束但结论是 ${run.conclusion}`);
        const logs = await api(`/repos/${owner}/${REPO}/actions/runs/${run.id}/logs`);
        fs.writeFileSync(path.join(ROOT, 'build-gh-logs.txt'), logs);
        throw new Error(`构建失败（${run.conclusion}），日志已存到 build-gh-logs.txt`);
      }
      console.log('   ✅ 构建成功');
      break;
    }
  }
  if (!runId) throw new Error('等待构建超时');

  // ---------- 5. 下载 artifact ----------
  console.log('⬇️  下载 IPA artifact…');
  const arts = await api(`/repos/${owner}/${REPO}/actions/runs/${runId}/artifacts`);
  const artifact = arts.artifacts?.find((a) => a.name.includes('ios-unsigned-ipa'));
  if (!artifact) throw new Error('找不到 artifact（构建可能没上传成功）');

  const zip = await requestRetry(
    `${API}/repos/${owner}/${REPO}/actions/artifacts/${artifact.id}/zip`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${TOKEN}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'hst-ios-builder',
      },
    },
    { retries: 5 }
  );
  if (zip.status < 200 || zip.status >= 300) {
    throw new Error(`下载 artifact 失败 → HTTP ${zip.status}`);
  }
  const zipBytes = zip.body;
  const zipPath = path.join(OUT_DIR, 'artifact.zip');
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(zipPath, zipBytes);
  console.log(`   已保存 ${zipPath}（${(zipBytes.length / 1048576).toFixed(1)} MB）`);

  // 解压（Windows 用 tar，macOS/Linux 用 unzip）
  const r = spawnSync('tar', ['-xf', zipPath, '-C', OUT_DIR], { encoding: 'utf8' });
  if (r.status !== 0) {
    spawnSync('unzip', ['-o', zipPath, '-d', OUT_DIR], { encoding: 'utf8' });
  }
  fs.rmSync(zipPath, { force: true });

  const ipa = fs.readdirSync(OUT_DIR).filter((f) => f.endsWith('.ipa'));
  /**
   * ⭐⭐ **文件名也带环境标识**（除了目录，文件名再区分一次 —— 防止发给别人时搞混）。
   *   `app-unsigned.ipa` → `app-unsigned-primary.ipa` / `app-unsigned-secondary.ipa`
   */
  const renamed = [];
  for (const f of ipa) {
    const base = f.replace(/\.ipa$/i, '');
    const tagged = `${base}-${ENV_KEY}.ipa`;
    const from = path.join(OUT_DIR, f);
    const to = path.join(OUT_DIR, tagged);
    if (fs.existsSync(to)) fs.rmSync(to, { force: true });
    fs.renameSync(from, to);
    renamed.push(tagged);
  }
  console.log('');
  console.log(`✅ IPA 产物（${ENV_LABEL} / ${ENV_KEY}）：`);
  for (const f of renamed) {
    const mb = (fs.statSync(path.join(OUT_DIR, f)).size / 1048576).toFixed(1);
    console.log(`   ${path.join('release', 'ios-ipa', ENV_KEY, f)}  (${mb} MB)`);
  }

  // ---------- 6. 删除仓库 ----------
  if (KEEP) {
    console.log('\n🔒 --keep 已指定，保留仓库');
  } else {
    console.log('\n🗑️  删除 GitHub 仓库（代码不留存）…');
    await api(`/repos/${owner}/${REPO}`, { method: 'DELETE' });
    console.log(`   已删除 ${owner}/${REPO}`);
  }

  console.log('');
  console.log('下一步：Windows 上用 Sideloadly 拖入 IPA 安装到 iPhone');
}

main().catch((e) => {
  console.error('');
  console.error('❌ ' + e.message);
  process.exit(1);
});
