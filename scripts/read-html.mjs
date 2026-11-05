// 用法: node scripts/read-html.mjs <相对路径> [startMarker]
import fs from 'node:fs';

const file = process.argv[2];
const marker = process.argv[3] ?? '<body>';
const html = fs.readFileSync(file, 'utf8');
const i = html.indexOf(marker);
console.log(i < 0 ? '(marker not found)' : html.slice(i));
