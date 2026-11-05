/** 精确提取 index.html 内联静态 A股 市场页的 `.grid` 宫格项（按 div 配平） */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

const start = html.indexOf('id="marketBody"');
const seg = html.slice(start, start + 30000);

let i = 0;
while ((i = seg.indexOf('<div class="grid', i + 1)) !== -1) {
  // div 配平
  const open = seg.indexOf('>', i);
  let depth = 1;
  let j = open + 1;
  const re = /<(\/?)div\b/g;
  re.lastIndex = j;
  let m;
  while ((m = re.exec(seg))) {
    depth += m[1] ? -1 : 1;
    if (depth === 0) {
      j = m.index;
      break;
    }
  }
  const inner = seg.slice(open + 1, j);
  const labels = [...inner.matchAll(/<span>([^<]*)<\/span>/g)].map((x) => x[1]);
  if (labels.length) console.log(`grid @${i}: ${labels.length}项: ${labels.join(', ')}`);
}
