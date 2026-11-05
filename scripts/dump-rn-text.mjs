// 列出 RN 源码中的中文字符串字面量（用于与原型可见文本比对）
import fs from 'node:fs';
import path from 'node:path';

const dir = process.argv[2] ?? 'src';
const root = path.resolve(dir);
const files = [];
(function walk(d) {
  for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name);
    if (f.isDirectory()) walk(p);
    else if (/\.tsx?$/.test(f.name)) files.push(p);
  }
})(root);

const re = /['"`]([^'"`\n]*[\u4e00-\u9fa5][^'"`\n]*)['"`]/g;
const out = new Map();
for (const f of files) {
  const text = fs.readFileSync(f, 'utf8');
  const set = new Set();
  let m;
  while ((m = re.exec(text))) set.add(m[1].trim());
  out.set(path.relative(process.cwd(), f), [...set]);
}
for (const [f, set] of out) {
  console.log(`\n## ${f}`);
  console.log(set.join(' | '));
}
