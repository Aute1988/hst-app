// 提取 index.html 的 <script> 内容
import fs from 'node:fs';
const html = fs.readFileSync('index.html', 'utf8');
const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
fs.writeFileSync('.tmp-spec/index-script.js', scripts.join('\n;\n'), 'utf8');
console.log('scripts:', scripts.length, 'bytes:', scripts.join('').length);
