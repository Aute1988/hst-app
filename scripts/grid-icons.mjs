/** 提取 index.html 内联静态 A股 市场页 `.grid` 中每个 `.gi` 的 SVG + 标签，与 RN 图标源 SVG 对比 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

const start = html.indexOf('id="marketBody"');
const seg = html.slice(start, start + 30000);

const gStart = seg.indexOf('<div class="grid');
const open = seg.indexOf('>', gStart);
const re = /<(\/?)div\b/g;
re.lastIndex = open + 1;
let depth = 1;
let end = -1;
let m;
while ((m = re.exec(seg))) {
  depth += m[1] ? -1 : 1;
  if (depth === 0) { end = m.index; break; }
}
const inner = seg.slice(open + 1, end);

// 逐个 .gi
const giRe = /<div class="gi"[^>]*>([\s\S]*?)<span>([^<]*)<\/span>\s*<\/div>/g;
let gi;
while ((gi = giRe.exec(inner))) {
  const svg = (gi[1].match(/<svg[\s\S]*?<\/svg>/) || [''])[0];
  console.log(`### ${gi[2]}`);
  console.log(svg);
  console.log('');
}
