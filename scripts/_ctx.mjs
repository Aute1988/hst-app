import fs from 'node:fs';
const t = fs.readFileSync(process.argv[2], 'utf8');
const key = process.argv[3];
const start = t.indexOf(key);
if (start < 0) { console.log('NOT FOUND'); process.exit(1); }
const n = Number(process.argv[4] || 1);
let idx = start, count = 0;
while (idx >= 0 && count < n) {
  console.log('=== @' + idx + ' ===');
  console.log(t.slice(idx, idx + Number(process.argv[5] || 3000)));
  idx = t.indexOf(key, idx + 1);
  count++;
}
