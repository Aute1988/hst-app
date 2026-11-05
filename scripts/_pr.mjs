import fs from 'node:fs';
const p = process.argv[2];
let s = fs.readFileSync(p, 'utf8');
s = s.replace(/^\uFEFF/, '').trim();
const o = JSON.parse(s);
if (Array.isArray(o.rows)) {
  for (const r of o.rows) {
    console.log(
      [r.d, r.tag, r.cls, JSON.stringify(r.own), r.fs, r.fw, r.color, r.ta, 'm=' + r.m, 'p=' + r.p, `x=${r.x}`, `y=${r.y}`, `${r.w}x${r.h}`].join(' | '),
    );
  }
} else {
  console.log(JSON.stringify(o, null, 1));
}
