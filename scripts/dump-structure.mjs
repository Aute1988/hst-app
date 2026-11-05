import fs from 'node:fs';

const html = fs.readFileSync('index.html', 'utf8');
const bodyStart = html.indexOf('<div class="pages">');
const seg = html.slice(bodyStart, bodyStart + 40000);

/** 简易标签栈解析，输出嵌套结构（只关心 class 名） */
const re = /<(\/?)([a-zA-Z][\w-]*)([^>]*?)(\/?)>/g;
const stack = [];
let m;
let out = [];
while ((m = re.exec(seg))) {
  const [, close, tag, attrs, selfClose] = m;
  const cls = /class="([^"]*)"/.exec(attrs);
  const id = /id="([^"]*)"/.exec(attrs);
  const label = cls ? cls[1] : '';
  if (close) {
    stack.pop();
    continue;
  }
  if (stack.length <= 4) {
    out.push(`${'  '.repeat(stack.length)}<${tag}${id ? ` #${id[1]}` : ''}${label ? ` .${label.split(' ').join(' .')}` : ''}>`);
  }
  if (!selfClose && !/^(img|input|br|hr|meta|link|source)$/i.test(tag)) {
    stack.push(tag);
  }
}
console.log(out.slice(0, 60).join('\n'));
