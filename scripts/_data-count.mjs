/**
 * 静态统计各数据源里**数组字面量**的元素个数
 * （不 import，避免拉起 react-native）
 */
import fs from 'node:fs';

const files = [
  'src/data/quotes.ts', 'src/data/features.ts', 'src/data/marketExtra.ts',
  'src/data/funds.ts', 'src/data/earnings.ts', 'src/data/liveNews.ts',
  'src/data/indexConstituents.ts', 'src/data/sectorStocks.ts',
];

const rows = [];
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8');
  const lines = src.split('\n');
  let name = null;
  let depth = 0;
  let start = 0;
  let count = 0;
  const flush = () => {
    if (name) rows.push([`${f.replace('src/data/', '')} · ${name}`, count]);
    name = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const L = lines[i];
    if (!name) {
      const m = L.match(/^export const ([A-Z_0-9]+)\s*(:[^=]*)?=\s*(\[|\{|new Map|new Array|\()/);
      if (m) {
        name = m[1];
        depth = 0;
        count = 0;
        start = i;
        if (/\[/.test(L.slice(L.indexOf('=')))) { depth = 1; }
      }
      continue;
    }
    // 统计顶层元素：统计行首的 `{` 或 `"` 或数字
    count += (L.match(/^\s{2,4}[{"'\d]/g) || []).length;
    if (/^\}/.test(L) || /^\];/.test(L)) { flush(); }
    if (count > 400) flush();
  }
  flush();
}

rows.sort((a, b) => a[1] - b[1]);
console.log('数据源'.padEnd(52) + '规模'.padStart(6));
for (const [n, c] of rows.slice(0, 40)) console.log(n.padEnd(52) + String(c).padStart(6));
