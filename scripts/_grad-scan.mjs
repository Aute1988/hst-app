import fs from 'node:fs';
const s = fs.readFileSync('20261102.html', 'utf8');
const lines = s.split(/\r?\n/);
lines.forEach((l, i) => {
  if (l.length > 3000) return;
  if (/shimmer|sweep|skeleton|@keyframes|\.hl\b|hl\{|news-mask|grad/i.test(l)) {
    console.log(i + 1 + ': ' + l.slice(0, 1000));
    console.log('---');
  }
});
