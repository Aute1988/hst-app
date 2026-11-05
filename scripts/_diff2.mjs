/** 双向对比两个 HTML 文件（按行） */
import fs from 'node:fs';
const a = fs.readFileSync(process.argv[2], 'utf8').split(/\r?\n/);
const b = fs.readFileSync(process.argv[3], 'utf8').split(/\r?\n/);
const max = Number(process.argv[4] || 60);
const filter = process.argv[5] || '';

// 简易 LCS（行级，文件不大可以接受）
const n = a.length, m = b.length;
const dp = [];
for (let i = 0; i <= n; i++) dp.push(new Uint32Array(m + 1));
for (let i = n - 1; i >= 0; i--) {
  for (let j = m - 1; j >= 0; j--) {
    dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  }
}
let i = 0, j = 0, shown = 0;
while (i < n && j < m) {
  if (a[i] === b[j]) { i++; j++; continue; }
  if (dp[i + 1][j] >= dp[i][j + 1]) {
    const l = a[i];
    if (!filter || l.includes(filter)) { console.log('- ' + (i + 1) + ': ' + l.slice(0, 400)); shown++; }
    i++;
  } else {
    const l = b[j];
    if (!filter || l.includes(filter)) { console.log('+ ' + (j + 1) + ': ' + l.slice(0, 400)); shown++; }
    j++;
  }
  if (shown > max) break;
}
console.log('--- remaining ---');
while (i < n) { const l = a[i]; if (!filter || l.includes(filter)) console.log('- ' + (i + 1) + ': ' + l.slice(0, 400)); i++; }
while (j < m) { const l = b[j]; if (!filter || l.includes(filter)) console.log('+ ' + (j + 1) + ': ' + l.slice(0, 400)); j++; }
