// 输出 index.html 每个 .page 的结构树
import fs from 'node:fs';

const html = fs.readFileSync('index.html', 'utf8');
const bodyStart = html.indexOf('<div class="pages">');
const bodyEnd = html.lastIndexOf('</div></div>\n</div>') > 0 ? html.lastIndexOf('</div></div>\n</div>') : html.length;
const seg = html.slice(bodyStart, bodyEnd);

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
  const label = cls ? '.' + cls[1].split(' ').join('.') : '';
  const idl = id ? ` #${id[1]}` : '';
  out.push(`${'  '.repeat(stack.length)}${tag}${idl}${label}`);
  if (!selfClose && !/^(img|input|br|hr|meta|link|source)$/i.test(tag)) stack.push(tag);
}
console.log(out.join('\n'));
