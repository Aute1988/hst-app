/**
 * Case 1 审计包装脚本 —— 避免 PowerShell 内联引号转义问题。
 * 用法: node scripts/_audit-case.mjs --proto "openFeat('新股IPO')" --route Ipo --proto-root ".sub" --rn-root '[data-testid="route-Ipo"]'
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const p = spawn(process.execPath, [path.join(ROOT, 'scripts/audit-case.mjs'), ...args], {
  stdio: 'inherit',
  cwd: ROOT,
});
p.on('exit', (code) => process.exit(code ?? 0));
