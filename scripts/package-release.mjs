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

/**
 * ⚠️ **中文文件名编码（2026-11-15 实测踩坑）**
 *
 * Windows 上的 bsdtar 默认用 **本地代码页（GBK/CP936）** 存 zip 条目名，
 * 并且 **不设置 UTF-8 标志位（bit 0x800）**。
 * ⇒ 中文文件名在 Linux / macOS / Python 上解压出来全是乱码：
 *     `PRD-╗¬╩ó═¿H5 (2).md`、`华盛通_logo.svg` → `╗¬╩ó═¿_logo.svg`
 *    用户看到的现象就是「zip 解压出来文件名全是乱码 / 看起来像损坏」。
 *
 * ✅ 修复：给 bsdtar 传 `--options hdrcharset=UTF-8`，
 *    强制用 UTF-8 存条目名 **并** 正确置上 UTF-8 标志位。
 */
const TAR_UTF8_OPTS = ['--options', 'hdrcharset=UTF-8'];

/** 生成 zip */
function makeZip(name, includeNodeModules) {
  const zip = path.join(OUT, name);
  if (fs.existsSync(zip)) fs.unlinkSync(zip);
  const entries = topEntries({ includeNodeModules });
  run(tarBin, ['-a', '-c', '-f', zip, ...TAR_UTF8_OPTS, ...entries]);
  verifyZip(zip);
  const mb = (fs.statSync(zip).size / 1024 / 1024).toFixed(2);
  console.log(`  ✓ ${name}  (${mb} MB)`);
  return zip;
}

/**
 * ⚠️ **打包后自检**：确认中文条目名的 UTF-8 标志位已置上 —— 否则不能上传。
 */
function verifyZip(zip) {
  const buf = fs.readFileSync(zip);
  let p = buf.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  let entries = 0;
  let utf8Names = 0;
  let nonAscii = 0;
  while (p > 0) {
    const flag = buf.readUInt16LE(p + 8);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const name = buf.slice(p + 46, p + 46 + nameLen);
    entries++;
    if (nameLen > 0) {
      const isAscii = name.every((b) => b >= 0x20 && b < 0x7f);
      if (!isAscii) {
        nonAscii++;
        if (flag & 0x800) utf8Names++;
      }
    }
    p += 46 + nameLen + extraLen + commentLen;
    if (buf.slice(p, p + 4).toString('binary') !== 'PK\x01\x02') break;
  }
  const ok = nonAscii === 0 || utf8Names === nonAscii;
  console.log(
    `  自检: 条目 ${entries}，非 ASCII 名 ${nonAscii}，带 UTF-8 标志 ${utf8Names} ` +
      `${ok ? '✓' : '❌ 中文名未标记 UTF-8！'}`,
  );
  if (!ok) {
    console.error('❌ zip 中文文件名编码有问题，中止打包');
    process.exit(1);
  }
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
    run(tarBin, ['-a', '-c', '-f', zip, ...TAR_UTF8_OPTS, '-C', dist, '.']);
    const mb = (fs.statSync(zip).size / 1024 / 1024).toFixed(2);
    console.log(`  ✓ hst-app-bundle-${STAMP}.zip  (${mb} MB)`);
  }
}

console.log('\n产物：');
for (const f of fs.readdirSync(OUT).sort()) {
  const size = (fs.statSync(path.join(OUT, f)).size / 1024 / 1024).toFixed(2);
  console.log(`  ${f}  ${size} MB`);
}
