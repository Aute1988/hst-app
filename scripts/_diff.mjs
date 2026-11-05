/** 对比两个 HTML 文件的差异行 */
import fs from 'node:fs';
const a = fs.readFileSync(process.argv[2], 'utf8').split(/\r?\n/);
const b = fs.readFileSync(process.argv[3], 'utf8').split(/\r?\n/);
// 简单的 LCS 太慢，用按行 hash 的多重集差异
const map = new Map();
a.forEach((l, i) => {
  if (!map.has(l)) map.set(l, []);
  map.get(l).push(i);
});
let shown = 0;
const max = Number(process.argv[4] || 40);
for (let i = 0; i < b.length; i++) {
  const l = b[i];
  const arr = map.get(l);
  if (arr && arr.length) { arr.pop(); continue; }
  console.log('+' + (i + 1) + ': ' + l.slice(0, 300));
  if (++shown > max) break;
}
