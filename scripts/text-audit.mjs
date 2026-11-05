// 全局文本审计：提取所有原型页面的可见文本，逐条检查 RN 源码中是否存在
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** 收集 RN 源码 */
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

/** 收集原型 HTML */
const htmlFiles = [];
(function walk(dir) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    if (f.isDirectory()) walk(path.join(dir, f.name));
    else if (/\.html$/.test(f.name)) htmlFiles.push(path.join(dir, f.name));
  }
})(path.join(ROOT, '组件'));

const htmlFiles2 = [path.join(ROOT, 'index.html')];

/** 从 HTML 中提取可见文本（去标签、去 script/style） */
function visibleText(html) {
  let s = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');
  // 只取 body 内
  const b = s.match(/<body[\s\S]*<\/body>/i);
  if (b) s = b[0];
  s = s.replace(/<[^>]+>/g, '\n');
  s = s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#\d+;/g, '');
  return s;
}

/** 提取候选文案 token：连续中文/字母数字（含常见符号），长度 >= 2 */
function tokens(text) {
  const out = new Set();
  const re = /[一-龥A-Za-z0-9][一-龥A-Za-z0-9·、，。：；？！「」（）()\-+%\/·\s]{1,30}/g;
  let m;
  while ((m = re.exec(text))) {
    const t = m[0].trim().replace(/\s+/g, ' ');
    if (!t) continue;
    // 至少含一个中文或长度>=3 的英文词
    if (!/[一-龥]/.test(t) && t.length < 4) continue;
    if (t.length > 26) continue;
    out.add(t);
  }
  return [...out];
}

const missing = [];
const seen = new Set();

for (const file of [...htmlFiles, ...htmlFiles2]) {
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  const html = fs.readFileSync(file, 'utf8');
  const text = visibleText(html);
  const toks = tokens(text);
  for (const t of toks) {
    if (srcAll.includes(t)) continue;
    if (seen.has(t)) continue;
    seen.add(t);
    // 找相近的（去掉部分字符）
    const key = t.replace(/\s/g, '');
    const hit = [...srcByFile.entries()].filter(([, s]) => s.includes(key) || s.includes(t.slice(0, Math.max(4, key.length - 2))));
    missing.push({ page: rel, text: t, near: hit.slice(0, 2).map(([f]) => f) });
  }
}

console.log(`原型页面 ${htmlFiles.length + htmlFiles2.length} 个，未在 RN 中命中的文本 token ${missing.length} 条\n`);
const byPage = {};
for (const m of missing) {
  (byPage[m.page] ||= []).push(m);
}
for (const [page, list] of Object.entries(byPage)) {
  console.log(`\n### ${page}  (${list.length})`);
  for (const m of list) {
    console.log(`  · 「${m.text}」${m.near.length ? '  ≈ ' + m.near.join(', ') : ''}`);
  }
}
