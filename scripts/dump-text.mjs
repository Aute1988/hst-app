// 提取原型组件 HTML 的可见文本 + 结构标签，用于与 RN 源码比对
import fs from 'node:fs';

const file = process.argv[2];
const html = fs.readFileSync(file, 'utf8');
const body = html.slice(html.indexOf('<body>'), html.lastIndexOf('</body>'));

// 去掉 svg 内部，避免图标 path 噪声
const noSvg = body.replace(/<svg[\s\S]*?<\/svg>/g, '<svg/>');

const texts = [];
const re = />([^<>]+)</g;
let m;
while ((m = re.exec(noSvg))) {
  const t = m[1].replace(/\s+/g, ' ').trim();
  if (t) texts.push(t);
}

const tags = [];
const tre = /<([a-zA-Z][\w-]*)([^>]*?)(\/?)>/g;
while ((m = tre.exec(noSvg))) {
  const cls = /class="([^"]*)"/.exec(m[2]);
  tags.push(`${m[1]}${cls ? '.' + cls[1].split(/\s+/).join('.') : ''}`);
}

console.log('### TEXTS');
console.log(texts.join(' | '));
console.log('### TAGS');
console.log(tags.join(' '));
