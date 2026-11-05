// 对比原型页可见文本 与 RN 实现文本，找出缺失内容
import fs from 'node:fs';
import path from 'node:path';
import { PAGE_TO_SCREEN } from './page-map.mjs';

const ROOT = process.cwd();

function readHtml(rel) {
  const html = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const body = html.slice(html.indexOf('<body>'), html.lastIndexOf('</body>'));
  const noSvg = body.replace(/<svg[\s\S]*?<\/svg>/g, ' ');
  const texts = [];
  const re = />([^<>]+)</g;
  let m;
  while ((m = re.exec(noSvg))) {
    const t = m[1].replace(/\s+/g, ' ').trim();
    if (t) texts.push(t);
  }
  return texts;
}

const srcCache = new Map();
function readSrc(rel) {
  if (!srcCache.has(rel)) srcCache.set(rel, fs.readFileSync(path.join(ROOT, rel), 'utf8'));
  return srcCache.get(rel);
}

const out = [];
for (const [page, files] of Object.entries(PAGE_TO_SCREEN)) {
  const proto = readHtml(page);
  const srcText = files.map(readSrc).join('\n')
    + '\n' + ['src/data/quotes.ts', 'src/data/funds.ts', 'src/data/features.ts', 'src/data/earnings.ts', 'src/data/marketExtra.ts', 'src/data/liveNews.ts']
      .map(readSrc).join('\n');
  const missing = [];
  for (const t of proto) {
    // 归一化：去掉标点与空白
    const norm = t.replace(/[\s,，。、：:；;（）()【】\[\]"'“”‘’·\-\/]/g, '');
    if (norm.length < 2) continue;
    if (!srcText.includes(t) && !srcText.replace(/\s/g, '').includes(norm)) {
      missing.push(t);
    }
  }
  out.push({ page, files, total: proto.length, missing });
}

const outPath = path.join(ROOT, '.tmp-spec/coverage.json');
fs.writeFileSync(outPath, JSON.stringify(out, null, 1), 'utf8');
const lines = [];
let tot = 0, miss = 0;
for (const o of out) { tot += o.total; miss += o.missing.length; }
lines.push(`原型可见文本片段 ${tot}，RN 中未找到 ${miss}`);
for (const o of out) {
  if (o.missing.length) {
    lines.push(`\n### ${o.page}  (${o.missing.length}/${o.total})  → ${o.files.join(', ')}`);
    lines.push('  ' + o.missing.join(' | '));
  }
}
fs.writeFileSync(path.join(ROOT, '.tmp-spec/coverage.txt'), lines.join('\n'), 'utf8');
console.log(`原型可见文本片段 ${tot}，RN 中未找到 ${miss}`);
