// 精确文案审计：提取原型页面中的「短标签/句子」文本节点，逐条核对 RN
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const srcFiles = [];
(function walk(dir) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    if (f.isDirectory()) walk(path.join(dir, f.name));
    else if (/\.tsx?$/.test(f.name)) srcFiles.push(path.join(dir, f.name));
  }
})(path.join(ROOT, 'src'));
const srcByFile = new Map(
  srcFiles.map((f) => [path.relative(ROOT, f).replace(/\\/g, '/'), fs.readFileSync(f, 'utf8')]),
);
const srcAll = [...srcByFile.values()].join('\n');

const htmlFiles = [];
(function walk(dir) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    if (f.isDirectory()) walk(path.join(dir, f.name));
    else if (/\.html$/.test(f.name)) htmlFiles.push(path.join(dir, f.name));
  }
})(path.join(ROOT, '组件'));
htmlFiles.push(path.join(ROOT, 'index.html'));

/** 提取 body 内「叶子文本节点」（去掉标签后按行切，过滤掉纯数字/图标） */
function labels(html) {
  let s = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ');
  const b = s.match(/<body[\s\S]*<\/body>/i);
  if (b) s = b[0];
  s = s.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '\n');
  s = s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
  const out = [];
  for (const raw of s.split('\n')) {
    const t = raw.trim();
    if (!t) continue;
    if (/^[\d\s.,:+\-–—%()/·×]*$/.test(t)) continue; // 纯数字
    if (t.length > 40) continue;
    if (/^https?:/.test(t)) continue;
    out.push(t);
  }
  return out;
}

const results = [];
for (const file of htmlFiles) {
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  const html = fs.readFileSync(file, 'utf8');
  const ls = labels(html);
  const miss = [];
  const local = new Set();
  for (const t of ls) {
    if (srcAll.includes(t)) continue;
    if (local.has(t)) continue;
    local.add(t);
    // 找近似：去掉末尾标点 / 去掉括号内容
    const stem = t.replace(/[？?！!。]$/g, '');
    const near = [...srcByFile.entries()].filter(([, s]) =>
      s.includes(stem) || (stem.length > 6 && s.includes(stem.slice(0, stem.length - 2))),
    );
    miss.push({ t, near: near.slice(0, 3).map(([f]) => f) });
  }
  if (miss.length) results.push({ rel, miss });
}

let total = 0;
for (const r of results) {
  console.log(`\n### ${r.rel}  (${r.miss.length})`);
  for (const m of r.miss) {
    total++;
    console.log(`  · 「${m.t}」${m.near.length ? '   ≈ ' + m.near.join(', ') : ''}`);
  }
}
console.log(`\n\n合计未命中 ${total} 条`);
