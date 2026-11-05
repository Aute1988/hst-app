// 用法: node scripts/dump-html.mjs <相对路径>
import fs from 'node:fs';

const file = process.argv[2];
const html = fs.readFileSync(file, 'utf8');

const bodyStart = html.indexOf('<body>');
const bodyEnd = html.lastIndexOf('</body>');
let seg = html.slice(bodyStart, bodyEnd);

const re = /<(\/?)([a-zA-Z][\w-]*)([^>]*?)(\/?)>/g;
const stack = [];
const out = [];
let m;
while ((m = re.exec(seg))) {
  const [, close, tag, attrs, selfClose] = m;
  if (close) {
    stack.pop();
    continue;
  }
  const cls = /class="([^"]*)"/.exec(attrs);
  const id = /id="([^"]*)"/.exec(attrs);
  const style = /style="([^"]*)"/.exec(attrs);
  const label = cls ? '.' + cls[1].split(' ').join('.') : '';
  const idl = id ? ` #${id[1]}` : '';
  const stl = style ? ` [style=${style[1]}]` : '';
  out.push(`${'  '.repeat(stack.length)}${tag}${idl}${label}${stl}`);
  if (!selfClose && !/^(img|input|br|hr|meta|link|source)$/i.test(tag)) stack.push(tag);
}
console.log(out.join('\n'));
