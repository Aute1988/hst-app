/**
 * 批量导出原型静态页面为可读文本（剥离 base64 图片），用于代码级审计。
 * 用法: node scripts/_dumpbatch.mjs <outFile> <page...>
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = process.argv[2];
const pages = process.argv.slice(3);
const chunks = [];
for (const p of pages) {
  const abs = path.join(ROOT, p);
  let buf = fs.readFileSync(abs);
  let html = buf.toString('utf8');
  if (html.includes('\uFFFD')) {
    try {
      html = new TextDecoder('gbk').decode(buf);
    } catch {
      /* keep */
    }
  }
  html = html.replace(/data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+/g, '[IMG]');
  html = html.replace(/<script[\s\S]*?<\/script>/g, '<!--script-->');
  const lines = html.split(/\r?\n/);
  chunks.push(
    `\n\n########## ${p} ##########\n` +
      lines.map((l, i) => `${String(i + 1).padStart(4, ' ')}| ${l}`).join('\n'),
  );
}
fs.mkdirSync(path.dirname(path.join(ROOT, out)), { recursive: true });
fs.writeFileSync(path.join(ROOT, out), chunks.join('\n'), 'utf8');
console.log(`-> ${out}`);
