/**
 * 临时 —— 扫仓库里的 UTF-8 BOM 文件（PowerShell Set-Content 会误加 BOM）
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SKIP = new Set(['node_modules', '.git', 'release', 'backup', '.expo', '.tmp-export', 'market-backend']);

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name) || e.name.startsWith('.tmp')) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx|js|jsx|cjs|mjs|json|md|mdc|css|html)$/.test(e.name)) {
      const fd = fs.openSync(full, 'r');
      const b = Buffer.alloc(3);
      const n = fs.readSync(fd, b, 0, 3, 0);
      fs.closeSync(fd);
      if (n === 3 && b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) {
        out.push(path.relative(ROOT, full));
      }
    }
  }
  return out;
}

const hits = walk(ROOT);
console.log(`BOM files: ${hits.length}`);
hits.forEach((f) => console.log('  ', f));
