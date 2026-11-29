/**
 * 临时 —— 切环境（只改 ACTIVE_ENV 一行，UTF-8 无损）
 * 用法：node scripts/_setenv.cjs primary|secondary
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const key = process.argv[2];
if (!['primary', 'secondary'].includes(key)) {
  console.error('❌ 参数只能是 primary / secondary');
  process.exit(1);
}

const p = path.join(ROOT, 'src', 'api', 'config.ts');
const before = fs.readFileSync(p, 'utf8');
const re = /export const ACTIVE_ENV: ApiEnvKey = '(primary|secondary)';/;
if (!re.test(before)) {
  console.error('❌ 没找到 ACTIVE_ENV 声明');
  process.exit(1);
}
const after = before.replace(re, `export const ACTIVE_ENV: ApiEnvKey = '${key}';`);
fs.writeFileSync(p, after, 'utf8');
console.log(`✅ ACTIVE_ENV => ${key}`);
