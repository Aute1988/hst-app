#!/usr/bin/env node
/**
 * 打包脚本 —— 生成压缩包到 release/ 目录：
 *
 *   1. hst-app-full-<日期>.zip      —— 完整包（含 node_modules，解压即用）
 *   2. hst-app-source-<日期>.zip    —— 源码包（不含依赖，需 npm ci）
 *   3. hst-app-bundle-<日期>.zip    —— 生产 bundle（Android + iOS）
 *
 * 用法：
 *   node scripts/package-release.mjs            # 全部打包
 *   node scripts/package-release.mjs --full     # 只打完整包（含依赖）
 *   node scripts/package-release.mjs --source   # 只打源码包
 *   node scripts/package-release.mjs --bundle   # 只打 bundle 包
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'release');
const STAMP = new Date().toISOString().slice(0, 10).replace(/-/g, '');

/**
 * ⚠️ 为什么不用 `--exclude`：
 *
 * bsdtar 的 `--exclude=dist` 匹配**任意层级**的 `dist` 目录，
 * 而 npm 包几乎每个都自带 `dist/`（本项目 116 个、3898 个文件）。
 * 一旦排除，npm 包的入口文件（`node_modules/expo/bin/cli`、
 * `node_modules/2g/dist/2g.js` 等）会丢失，解压后应用直接崩。
 *
 * `--exclude=./dist` 也**无效** —— bsdtar 匹配时会剥掉 `./` 前缀，
 * 语义与 `--exclude=dist` 完全相同（已实测验证）。
 *
 * ✅ 正确做法：**显式列出要打包的顶层条目**，不用任何 glob 排除。
 */
const EXCLUDE_NAMES = new Set([
  '.git', '.expo', 'android', 'ios', 'dist', 'release',
  '.vscode', '.idea', '.DS_Store', 'Thumbs.db',
  // 构建产物 / 派生目录（可由 npm run 重新生成，不入包）
  'dist-web', 'dark', '20261102_files',
  '.expo-shared', '.cache', 'coverage',
]);

/** 单文件排除：私钥、日志、临时产物 */
const EXCLUDE_FILE_RE = /\.(pem|key|p12|keystore|jks)$|^\.(serve|web|web3)\.(err|out)$|^\.audit-/;

const args = process.argv.slice(2);
const wantFull = args.length === 0 || args.includes('--full');
const wantSource = args.length === 0 || args.includes('--source');
const wantBundle = args.length === 0 || args.includes('--bundle');

fs.mkdirSync(OUT, { recursive: true });

function run(cmd, cmdArgs) {
  return execFileSync(cmd, cmdArgs, { cwd: ROOT, stdio: 'inherit' });
}

const isWin = process.platform === 'win32';
const tarBin = isWin ? 'tar.exe' : 'tar';

/** 收集要打包的顶层条目 */
function topEntries({ includeNodeModules }) {
  return fs.readdirSync(ROOT, { withFileTypes: true })
    .filter((e) => {
      const n = e.name;
      if (EXCLUDE_NAMES.has(n)) return false;
      if (n.startsWith('.tmp')) return false;
      if (n.endsWith('.log')) return false;
      if (n.endsWith('.zip')) return false;
      if (EXCLUDE_FILE_RE.test(n)) return false;
      if (n === 'node_modules') return includeNodeModules;
      return true;
    })
    .map((e) => e.name);
}

/** 生成 zip */
function makeZip(name, includeNodeModules) {
  const zip = path.join(OUT, name);
  if (fs.existsSync(zip)) fs.unlinkSync(zip);
  const entries = topEntries({ includeNodeModules });
  run(tarBin, ['-a', '-c', '-f', zip, ...entries]);
  const mb = (fs.statSync(zip).size / 1024 / 1024).toFixed(2);
  console.log(`  ✓ ${name}  (${mb} MB)`);
  return zip;
}

if (wantFull) {
  console.log('▶ 打包完整包（含 node_modules，解压即用）…');
  if (!fs.existsSync(path.join(ROOT, 'node_modules'))) {
    console.warn('  ⚠ 未找到 node_modules，请先执行 npm ci');
  } else {
    makeZip(`hst-app-full-${STAMP}.zip`, true);
  }
}

if (wantSource) {
  console.log('▶ 打包源码包（不含 node_modules）…');
  makeZip(`hst-app-source-${STAMP}.zip`, false);
}

if (wantBundle) {
  console.log('▶ 打包生产 bundle…');
  const dist = path.join(ROOT, 'dist');
  if (!fs.existsSync(dist)) {
    console.warn('  ⚠ 未找到 dist/，请先执行 npx expo export --platform android --platform ios --output-dir dist');
  } else {
    const zip = path.join(OUT, `hst-app-bundle-${STAMP}.zip`);
    if (fs.existsSync(zip)) fs.unlinkSync(zip);
    run(tarBin, ['-a', '-c', '-f', zip, '-C', dist, '.']);
    const mb = (fs.statSync(zip).size / 1024 / 1024).toFixed(2);
    console.log(`  ✓ hst-app-bundle-${STAMP}.zip  (${mb} MB)`);
  }
}

console.log('\n产物：');
for (const f of fs.readdirSync(OUT).sort()) {
  const size = (fs.statSync(path.join(OUT, f)).size / 1024 / 1024).toFixed(2);
  console.log(`  ${f}  ${size} MB`);
}
