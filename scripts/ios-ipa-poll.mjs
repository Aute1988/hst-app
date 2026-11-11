/**
 * 轮询 iOS IPA 构建并下载产物（走 api.github.com，github.com 被阻）
 * 用法: node scripts/ios-ipa-poll.mjs [--run <id>]
 */
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const API = 'https://api.github.com';
const TOKEN = process.env.GITHUB_TOKEN;
const OWNER = 'Aute1988';
const REPO = 'hst-app';
const OUT_DIR = path.join(ROOT, 'release', 'ios-ipa');
const WORKFLOW = 'build-ios-unsigned.yml';

const args = process.argv.slice(2);
const argOf = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };

function request(url, { method = 'GET', headers = {}, body, redirect = 0 } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const payload = body ? Buffer.from(body) : null;
    const req = https.request({
      hostname: u.hostname, path: u.pathname + u.search, method,
      headers: { ...headers, Connection: 'close', ...(payload ? { 'Content-Length': payload.length } : {}) },
    }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        res.resume();
        if (redirect >= 5) return reject(new Error('重定向次数过多'));
        const next = new URL(res.headers.location, url).toString();
        const same = new URL(next).hostname === u.hostname;
        return resolve(request(next, { method: 'GET', headers: same ? headers : {}, redirect: redirect + 1 }));
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
      res.on('error', reject);
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function api(endpoint, { method = 'GET', body, raw = false } = {}) {
  const res = await request(`${API}${endpoint}`, {
    method,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'hst-poll',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (raw) {
    if (res.status < 200 || res.status >= 300) throw new Error(`${method} ${endpoint} → ${res.status}`);
    return res.body;
  }
  const text = res.body.toString('utf8');
  const json = text ? JSON.parse(text) : null;
  if (res.status < 200 || res.status >= 300) throw new Error(`${method} ${endpoint} → ${res.status}: ${json?.message || text.slice(0, 150)}`);
  return json;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- 找 run ---------- */
let runId = argOf('--run');
if (!runId) {
  const runs = await api(`/repos/${OWNER}/${REPO}/actions/workflows/${WORKFLOW}/runs?per_page=5`);
  const r = runs.workflow_runs?.[0];
  if (!r) { console.error('❌ 找不到 workflow run'); process.exit(1); }
  runId = String(r.id);
}
console.log(`run id = ${runId}`);

/* ---------- 轮询 ---------- */
const deadline = Date.now() + 55 * 60 * 1000;
let done = false;
let lastStatus = '';
while (Date.now() < deadline) {
  await sleep(30000);
  let run = null;
  for (let i = 0; i < 4; i++) {
    try { run = await api(`/repos/${OWNER}/${REPO}/actions/runs/${runId}`); break; }
    catch (e) { console.log(`  （轮询重试 ${i + 1}/4：${e.message.slice(0, 60)}）`); await sleep(10000); }
  }
  if (!run) continue;
  const label = `${run.status} / ${run.conclusion || '—'}`;
  if (label !== lastStatus) {
    console.log(`  [${new Date().toLocaleTimeString('zh-CN')}] ${label}`);
    lastStatus = label;
  }
  if (run.status === 'completed') {
    done = true;
    if (run.conclusion !== 'success') {
      console.log(`\n❌ 构建失败：${run.conclusion}`);
      try {
        const logs = await api(`/repos/${OWNER}/${REPO}/actions/runs/${runId}/logs`);
        fs.writeFileSync(path.join(ROOT, 'build-gh-logs.txt'), logs);
        console.log('   日志：build-gh-logs.txt');
        const txt = logs.toString('utf8');
        for (const line of txt.split('\n')) {
          if (/error|Error|ERROR|fail|Fail|❌|✗/i.test(line)) console.log('   ' + line.slice(0, 220));
        }
      } catch (e) { console.log('   （日志拉取失败：' + e.message + '）'); }
      process.exit(1);
    }
    console.log('   ✅ 构建成功');
    break;
  }
}
if (!done) { console.error('❌ 等待超时'); process.exit(1); }

/* ---------- 下载 artifact ---------- */
console.log('⬇️  下载 artifact…');
const arts = await api(`/repos/${OWNER}/${REPO}/actions/runs/${runId}/artifacts`);
console.log('   artifacts:', arts.artifacts?.map((a) => a.name).join(', ') || '（空）');
const artifact = arts.artifacts?.find((a) => a.name.includes('ios-unsigned-ipa')) || arts.artifacts?.[0];
if (!artifact) { console.error('❌ 找不到 artifact'); process.exit(1); }

const zip = await api(`/repos/${OWNER}/${REPO}/actions/artifacts/${artifact.id}/zip`, { raw: true });
fs.mkdirSync(OUT_DIR, { recursive: true });
const zipPath = path.join(OUT_DIR, 'artifact.zip');
fs.writeFileSync(zipPath, zip);
console.log(`   已保存 ${(zip.length / 1048576).toFixed(1)} MB`);

const r = spawnSync('tar', ['-xf', zipPath, '-C', OUT_DIR], { encoding: 'utf8' });
if (r.status !== 0) spawnSync('unzip', ['-o', zipPath, '-d', OUT_DIR], { encoding: 'utf8' });
fs.rmSync(zipPath, { force: true });

const ipas = fs.readdirSync(OUT_DIR).filter((f) => f.endsWith('.ipa'));
if (!ipas.length) { console.error('❌ 解压后没找到 .ipa'); process.exit(1); }
console.log('\n✅ IPA 产物：');
for (const f of ipas) {
  const mb = (fs.statSync(path.join(OUT_DIR, f)).size / 1048576).toFixed(1);
  console.log(`   ${path.join('release', 'ios-ipa', f)}  (${mb} MB)`);
}
