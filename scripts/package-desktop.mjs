#!/usr/bin/env node
/**
 * 按用户要求打包到**桌面**：`202011030500.zip`（含依赖）
 *
 * 用法：node scripts/package-desktop.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DESKTOP = path.join(os.homedir(), 'Desktop');
const NAME = '202011030500.zip';
const ZIP = path.join(DESKTOP, NAME);

const EXCLUDE_NAMES = new Set([
  '.git', '.expo', 'android', 'ios', 'dist', 'release',
  '.vscode', '.idea', '.DS_Store', 'Thumbs.db',
]);

/** 收集要打包的顶层条目 */
const entries = fs.readdirSync(ROOT, { withFileTypes: true })
  .filter((e) => {
    const n = e.name;
    if (EXCLUDE_NAMES.has(n)) return false;
    if (n.startsWith('.tmp')) return false;
    if (n.endsWith('.log')) return false;
    if (n.endsWith('.zip')) return false;
    if (n === NAME) return false;
    // 排除历史调试截图（审计过程产物，不属于项目资产）
    if (/^\.(audit|p|r|f|t)-.*\.png$/i.test(n)) return false;
    if (/^\.(web\.(err|out)|disk-probe\.tmp)$/.test(n)) return false;
    return true;
  })
  .map((e) => e.name);

console.log('打包条目：', entries.join(', '));

if (!fs.existsSync(DESKTOP)) {
  console.error('未找到桌面目录：', DESKTOP);
  process.exit(1);
}
if (fs.existsSync(ZIP)) fs.unlinkSync(ZIP);

const isWin = process.platform === 'win32';
const tarBin = isWin ? 'tar.exe' : 'tar';

execFileSync(tarBin, ['-a', '-c', '-f', ZIP, ...entries], {
  cwd: ROOT,
  stdio: 'inherit',
  maxBuffer: 1024 * 1024 * 256,
});

const mb = (fs.statSync(ZIP).size / 1024 / 1024).toFixed(2);
console.log(`\n✓ ${ZIP}  (${mb} MB)`);
