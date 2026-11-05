// 提取 index.html 内联 <style> 并与 样式/components.css 对比，找出选择器冲突/差异
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\//, '')), '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const m = html.match(/<style>([\s\S]*?)<\/style>/);
if (!m) {
  console.log('index.html 无内联 <style>');
  process.exit(0);
}
const inline = m[1];
fs.writeFileSync(path.join(ROOT, '.tmp-index-inline.css'), inline);

const comp = fs.readFileSync(path.join(ROOT, '样式/components.css'), 'utf8');

/** 把 CSS 拆成 { selector -> [decls] }，保留顺序 */
function parse(css) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const map = new Map();
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let mm;
  while ((mm = re.exec(clean))) {
    const sel = mm[1].trim().replace(/\s+/g, ' ');
    if (sel.startsWith('@')) continue;
    const decls = mm[2]
      .split(';')
      .map((d) => d.trim())
      .filter(Boolean)
      .join('; ');
    if (!map.has(sel)) map.set(sel, []);
    map.get(sel).push(decls);
  }
  return map;
}

const A = parse(inline);
const B = parse(comp);

const targets = process.argv.slice(2);
const keys = targets.length
  ? targets
  : [...new Set([...A.keys(), ...B.keys()])];

const lines = [];
for (const k of keys) {
  const a = A.get(k);
  const b = B.get(k);
  if (a && !b) {
    lines.push(`[only-index] ${k} :: ${a.join(' | ')}`);
  } else if (!a && b) {
    lines.push(`[only-comp]  ${k} :: ${b.join(' | ')}`);
  } else if (JSON.stringify(a) !== JSON.stringify(b)) {
    lines.push(`[diff] ${k}`);
    lines.push(`   index : ${a.join(' | ')}`);
    lines.push(`   comp  : ${b.join(' | ')}`);
  }
}
fs.writeFileSync(path.join(ROOT, '.tmp-css-diff.txt'), lines.join('\n'));
console.log(`差异行数：${lines.length}，已写入 .tmp-css-diff.txt`);
