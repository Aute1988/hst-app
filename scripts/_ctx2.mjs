import fs from 'node:fs';
const t = fs.readFileSync(process.argv[2], 'utf8');
const key = process.argv[3];
const before = Number(process.argv[4] || 100);
const after = Number(process.argv[5] || 2000);
let idx = -1, count = 0;
while (count < 3) {
  idx = t.indexOf(key, idx + 1);
  if (idx < 0) break;
  count++;
  console.log('=== @' + idx + ' ===');
  console.log(t.slice(Math.max(0, idx - before), idx + after));
}
if (count === 0) console.log('NOT FOUND');
