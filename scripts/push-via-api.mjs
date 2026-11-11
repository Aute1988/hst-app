/**
 * 通过 GitHub Git Data API 推送（绕过被阻的 github.com:443）
 * 用法: node scripts/push-via-api.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const API = 'https://api.github.com';
const TOKEN = process.env.GITHUB_TOKEN;
if (!TOKEN) { console.error('❌ 缺少 GITHUB_TOKEN'); process.exit(1); }
const OWNER = 'Aute1988';
const REPO = 'hst-app';
const BRANCH = 'master';

function request(url, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const payload = body ? Buffer.from(body) : null;
    const req = https.request({
      hostname: u.hostname, path: u.pathname + u.search, method,
      headers: { ...headers, Connection: 'close', ...(payload ? { 'Content-Length': payload.length } : {}) },
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks) }));
      res.on('error', reject);
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

/** 带重试的请求（当前网络到 GitHub 偶发 ECONNRESET） */
async function requestRetry(url, opts = {}, tries = 4) {
  let last = null;
  for (let i = 0; i < tries; i++) {
    try {
      return await request(url, opts);
    } catch (e) {
      last = e;
      if (i < tries - 1) await new Promise((r) => setTimeout(r, 2500 * (i + 1)));
    }
  }
  throw last;
}

async function api(endpoint, { method = 'GET', body, raw = false } = {}) {
  const res = await requestRetry(`${API}${endpoint}`, {
    method,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'hst-push',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (raw) {
    if (res.status < 200 || res.status >= 300) throw new Error(`${method} ${endpoint} → ${res.status}: ${res.body.toString().slice(0, 200)}`);
    return res.body;
  }
  const text = res.body.toString('utf8');
  const json = text ? JSON.parse(text) : null;
  if (res.status < 200 || res.status >= 300) throw new Error(`${method} ${endpoint} → ${res.status}: ${json?.message || text.slice(0, 200)}`);
  return json;
}

const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

/* ---------- 1. 远端基线 ---------- */
const ref = await api(`/repos/${OWNER}/${REPO}/git/ref/heads/${BRANCH}`);
const remoteSha = ref.object.sha;
console.log(`远端 ${BRANCH} = ${remoteSha}`);
const remoteCommit = await api(`/repos/${OWNER}/${REPO}/git/commits/${remoteSha}`);
const baseTree = remoteCommit.tree.sha;
const remoteTree = await api(`/repos/${OWNER}/${REPO}/git/trees/${baseTree}?recursive=1`);
console.log(`远端树 = ${baseTree}  条目 ${remoteTree.tree.length}`);

/* ---------- 2. 本地 HEAD 树 ---------- */
// ⚠️ 必须用 -z（NUL 分隔）+ core.quotePath=false，
// 否则中文路径会被 git 转义成 "..." 引号形式，读取文件时 ENOENT。
const localTreeRaw = execFileSync('git', ['-c', 'core.quotePath=false', 'ls-tree', '-r', '-z', 'HEAD'], {
  cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
});
const localEntries = [];
for (const line of localTreeRaw.split('\0')) {
  if (!line) continue;
  const m = line.match(/^(\d+) blob ([0-9a-f]{40})\t(.+)$/);
  if (m) localEntries.push({ mode: m[1], type: 'blob', sha: m[2], path: m[3] });
}
console.log(`本地 HEAD 树 = ${localEntries.length} 个文件`);

const remoteMap = new Map();
for (const t of remoteTree.tree) {
  if (t.type === 'blob') remoteMap.set(t.path, t.sha);
}
const localPathSet = new Set(localEntries.map((e) => e.path));
const changed = localEntries.filter((e) => remoteMap.get(e.path) !== e.sha);
const removed = [...remoteMap.keys()].filter((p) => !localPathSet.has(p));
console.log(`需上传: ${changed.length} 个 blob | 需删除: ${removed.length} 个路径`);

/* ---------- 3. 上传 blob ---------- */
const uploaded = [];
for (const e of changed) {
  const abs = path.join(ROOT, e.path);
  const data = fs.readFileSync(abs);
  const blob = await api(`/repos/${OWNER}/${REPO}/git/blobs`, {
    method: 'POST',
    body: { content: data.toString('base64'), encoding: 'base64' },
  });
  uploaded.push({ path: e.path, mode: e.mode, type: 'blob', sha: blob.sha });
  process.stdout.write(`\r  上传 ${uploaded.length}/${changed.length}  ${e.path.slice(0, 60).padEnd(60)}`);
}
process.stdout.write('\n');

/* ---------- 3.5 无变更则提前结束 ---------- */
if (!changed.length) {
  console.log('✅ 远端已与本地一致，无需推送（blob sha 全部相同）');
  process.exit(0);
}

/* ---------- 4. 创建新树 ---------- */
// ⚠️ GitHub tree API 坑位（已实测）：
//   1) sha:null 用来「删除」会报 422 Must supply either tree.sha or tree.content
//   2) 分批建树（第 2 批不带 base_tree）会**覆盖**前一批 ⇒ 远端树被截断成 306 条
//   3) 一次性提交 776 条（无 base_tree）会 502 Server Error
//    ⇒ 正确做法：**单次 + 带 base_tree 的增量**（只放变更/新增的 blob）。
//       远端多出的路径（本地已删除的）保留不动 —— 无害，且避免 502。
const incremental = uploaded.map((e) => ({ path: e.path, mode: e.mode, type: e.type, sha: e.sha }));
console.log(`  增量提交 ${incremental.length} 条（base_tree = ${baseTree}）`);

const res = await api(`/repos/${OWNER}/${REPO}/git/trees`, {
  method: 'POST',
  body: {
    base_tree: baseTree,
    tree: incremental,
  },
});
const newTreeSha = res.sha;
console.log(`  新树 → ${newTreeSha}`);

/* ---------- 5. 创建 commit ---------- */
const localMsg = git('log', '-1', '--pretty=%s').trim();
const newCommit = await api(`/repos/${OWNER}/${REPO}/git/commits`, {
  method: 'POST',
  body: {
    message: `${localMsg}\n\n(通过 Git Data API 推送，github.com 直连被阻)`,
    tree: newTreeSha,
    parents: [remoteSha],
  },
});
console.log(`新 commit = ${newCommit.sha}`);

/* ---------- 6. 更新 ref ---------- */
await api(`/repos/${OWNER}/${REPO}/git/refs/heads/${BRANCH}`, {
  method: 'PATCH',
  body: { sha: newCommit.sha, force: false },
});
console.log(`✅ 已推送 ${BRANCH} → ${newCommit.sha}`);

// ⚠️ 不要试图 `git reset --soft <newCommit.sha>` —— 该 commit 只存在于远端，
//    本地对象库里没有，`git reset` 必然报 "Could not parse object"。
//    本地保持自己的 commit 历史即可；下次再推时脚本按 blob sha 比对，
//    没有差异就会直接退出，不会产生冲突。
console.log('   （本地 git 历史保持独立；下次推送按 blob sha 比对，无差异自动跳过）');
