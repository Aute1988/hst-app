/**
 * 轮询 Android APK 构建并下载产物（走 api.github.com）
 * 用法: node scripts/apk-poll.mjs [--run <id>]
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
const OUT_DIR = path.join(ROOT, 'release', 'android-apk');
const WORKFLOW = 'build-android-apk.yml';

const args = process.argv.slice(2);
const argOf = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };

function request(url, { method = 'GET', headers = {}, redirect = 0 } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = https.request({
      hostname: u.hostname, path: u.pathname + u.search, method,
      headers: { ...headers, Connection: 'close' },
    }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        res.resume();
        if (redirect >= 8) return reject(new Error('重定向过多'));
        const next = new URL(res.headers.location, url).toString();
        const same = new URL(next).hostname === u.hostname;
        console.log(`  → 302 → ${new URL(next).hostname}`);
        return resolve(request(next, { method: 'GET', headers: same ? headers : {}, redirect: redirect + 1 }));
      }
      const chunks = [];
      let got = 0;
      res.on('data', (c) => {
        chunks.push(c); got += c.length;
        if (got % 1048576 < 65536) process.stdout.write(`\r  已下载 ${(got / 1048576).toFixed(1)} MB`);
      });
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks) }));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end();
  });
}

async function withRetry(fn, tries = 5) {
  let last;
  for (let i = 0; i < tries; i++) {
    try { return await fn(); } catch (e) {
      last = e;
      console.log(`\n  重试 ${i + 1}/${tries}：${e.message.slice(0, 70)}`);
      await new Promise((r) => setTimeout(r, 3000 * (i + 1)));
    }
  }
  throw last;
}

async function api(endpoint, { method = 'GET', body } = {}) {
  const res = await withRetry(() => request(`${API}${endpoint}`, {
    method,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'hst-apk-poll',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  }));
  const text = res.body.toString('utf8');
  const json = text ? JSON.parse(text) : null;
  if (res.status < 200 || res.status >= 300) throw new Error(`${endpoint} → ${res.status}: ${json?.message || text.slice(0, 150)}`);
  return json;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let runId = argOf('--run');
if (!runId) {
  const runs = await api(`/repos/${OWNER}/${REPO}/actions/workflows/${WORKFLOW}/runs?per_page=5`);
  runId = String(runs.workflow_runs?.[0]?.id);
  if (!runId) { console.error('❌ 找不到 run'); process.exit(1); }
}
console.log(`run id = ${runId}`);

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
  if (label !== lastStatus) { console.log(`  [${new Date().toLocaleTimeString('zh-CN')}] ${label}`); lastStatus = label; }
  if (run.status === 'completed') {
    done = true;
    if (run.conclusion !== 'success') {
      console.log(`\n❌ 构建失败：${run.conclusion}`);
      try {
        const logs = await api(`/repos/${OWNER}/${REPO}/actions/runs/${runId}/logs`);
        fs.writeFileSync(path.join(ROOT, 'build-apk-logs.txt'), logs);
        console.log('   日志：build-apk-logs.txt');
        for (const line of logs.toString('utf8').split('\n')) {
          if (/error|fail|❌|✗|FAILURE/i.test(line)) console.log('   ' + line.slice(0, 220));
        }
      } catch (e) { console.log('   （日志拉取失败：' + e.message + '）'); }
      process.exit(1);
    }
    console.log('   ✅ 构建成功');
    break;
  }
}
if (!done) { console.error('❌ 等待超时'); process.exit(1); }

console.log('⬇️  下载 artifact…');
const arts = await api(`/repos/${OWNER}/${REPO}/actions/runs/${runId}/artifacts`);
console.log('   artifacts:', arts.artifacts?.map((a) => a.name).join(', ') || '（空）');
const artifact = arts.artifacts?.find((a) => a.name.includes('android-apk')) || arts.artifacts?.[0];
if (!artifact) { console.error('❌ 找不到 artifact'); process.exit(1); }

const zip = await withRetry(() => request(`${API}/repos/${OWNER}/${REPO}/actions/artifacts/${artifact.id}/zip`, {
  headers: { Authorization: `Bearer ${TOKEN}`, Accept: 'application/vnd.github+json', 'User-Agent': 'hst-apk-poll' },
}));
process.stdout.write('\n');
fs.mkdirSync(OUT_DIR, { recursive: true });
const zipPath = path.join(OUT_DIR, 'artifact.zip');
fs.writeFileSync(zipPath, zip.body);
console.log(`   已保存 ${(zip.body.length / 1048576).toFixed(1)} MB`);

const r = spawnSync('tar', ['-xf', zipPath, '-C', OUT_DIR], { encoding: 'utf8' });
if (r.status !== 0) spawnSync('unzip', ['-o', zipPath, '-d', OUT_DIR], { encoding: 'utf8' });
fs.rmSync(zipPath, { force: true });

for (const f of fs.readdirSync(OUT_DIR)) {
  const st = fs.statSync(path.join(OUT_DIR, f));
  console.log(`   ${f}  ${(st.size / 1048576).toFixed(2)} MB  ${st.mtime.toISOString()}`);
}
