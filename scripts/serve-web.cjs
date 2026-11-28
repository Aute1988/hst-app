// 本地起服务（Web / H5）
//
// ⚠️ **会自动解除「资金页未开户门禁」**（仅本地构建产物，不动 `src/` 源码、不动后端）
//
// 用法：
//   npm run serve:web
//
// 流程：
//   1) expo export（重新构建 web 产物）
//   2) patch 产物里的 fetchAccountStatus → 永远返回「已开户」
//   3) 起静态服务器（默认 11113 端口）
//
// ⚠️ **每次重新 export 后都要重跑本脚本**（bundle 文件名带 hash，patch 会失效）。

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, '.tmp-prod');
const PORT = process.env.HST_PORT || '11113';

function run(cmd, args) {
  execFileSync(cmd, args, { cwd: ROOT, stdio: 'inherit', shell: true });
}

console.log('[1/3] expo export …');
run('npx', ['expo', 'export', '--platform', 'web', '--output-dir', '.tmp-prod']);

console.log('[2/3] 注入本地自动登录 + 解除资金页门禁 …');
run('node', [path.join(ROOT, 'scripts', 'dev-local-login.cjs'), '.tmp-prod']);

console.log(`[3/3] 启动服务 http://localhost:${PORT} …`);
const child = spawn(process.execPath, [path.join(ROOT, 'scripts', 'serve.mjs'), '.tmp-prod', PORT], {
  cwd: ROOT,
  stdio: 'inherit',
});
child.on('exit', (code) => process.exit(code ?? 0));
