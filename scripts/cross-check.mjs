// 交叉核对：原型用到的 class 是否在 RN 源码中有对应实现
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const classes = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'scripts/prototype-classes.json'), 'utf8'),
);

// 收集 RN 源码文本
const srcFiles = [];
(function walk(dir) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    if (f.isDirectory()) walk(path.join(dir, f.name));
    else if (/\.tsx?$/.test(f.name)) srcFiles.push(path.join(dir, f.name));
  }
})(path.join(ROOT, 'src'));

const srcText = srcFiles.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
/** 文件路径 → 源码文本（用于定位某个 class 具体在哪个文件中缺失） */
const srcByFile = new Map(srcFiles.map((f) => [path.relative(ROOT, f), fs.readFileSync(f, 'utf8')]));

/** 在所有源码中检索某个 class 标识，返回命中的文件列表 */
function findClass(cls) {
  const re = new RegExp(`\\b${cls}\\b`);
  const hits = [];
  for (const [file, text] of srcByFile) {
    if (re.test(text)) hits.push(file);
  }
  return hits;
}

// 结构性 / 状态类（非样式类），在 RN 中以其他方式实现
const IGNORE = new Set([
  'g-phone', 'scroll', 'sub', 'splash', 'tabbar', 'toast', 'sheet', 'mask',
  'num', 'flash', 'up', 'down', 'flat', 'on', 'u', 'd', 'ic2', 's', 'a1', 'a2',
  'w', 'ring', 'sa1', 'sa2', 'sw', 'flt', 'ok', 'st', 'mk', 'live', 'hd-icons',
]);

const missing = {};
for (const page of classes) {
  const miss = page.classes.filter(
    (c) => !IGNORE.has(c) && !new RegExp(`\\b${c}\\b`).test(srcText),
  );
  if (miss.length) missing[page.file] = miss;
}

const total = classes.reduce((s, p) => s + p.classes.length, 0);
console.log(`原型 class 总引用（去重后按页）：${total}`);
console.log(`未在 RN 中找到同名标识的页面数：${Object.keys(missing).length}\n`);
for (const [f, m] of Object.entries(missing)) {
  const detail = m
    .map((c) => {
      const hits = findClass(c);
      return hits.length ? `${c}（命中 ${hits.slice(0, 2).join(', ')}）` : c;
    })
    .join(', ');
  console.log(`${f}\n  → ${detail}`);
}
