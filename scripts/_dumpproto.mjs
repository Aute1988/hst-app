/**
 * 把原型静态页面导出为 UTF-8 文本，便于逐页审计。
 * 用法: node scripts/_dumpproto.mjs <相对路径> <outFile>
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = process.argv[2];
const out = process.argv[3] ?? '.tmp/proto-page.txt';
const abs = path.join(ROOT, src);
let buf = fs.readFileSync(abs);
let html = buf.toString('utf8');
// 若 utf8 解码出现替换字符，说明是 GBK
if (/�/.test(html)) {
  try {
    html = new TextDecoder('gbk').decode(buf);
  } catch {
    /* keep */
  }
}
// 去掉 <script> 与 <style> 主体，保留行号引用
html = html.replace(/<script[\s\S]*?<\/script>/g, '<!--script-->');
const lines = html.split(/\r?\n/);
const numbered = lines
  .map((l, i) => `${String(i + 1).padStart(4, ' ')}| ${l}`)
  .join('\n');
fs.mkdirSync(path.dirname(path.join(ROOT, out)), { recursive: true });
fs.writeFileSync(path.join(ROOT, out), numbered, 'utf8');
console.log(`${src} -> ${out} (${lines.length} 行)`);
