import fs from 'node:fs';
import path from 'node:path';
const SPEC = '.tmp-spec';
const idx = fs.readFileSync(path.join(SPEC, '_index.txt'), 'utf8').trim().split('\n').map((l) => l.split('\t'));
const out = [];
for (let i = 0; i < 84; i++) {
  const id = String(i).padStart(2, '0');
  const md = fs.readFileSync(path.join(SPEC, id + '.md'), 'utf8');
  const struct = (md.split('--STRUCT--')[1] || '').split('--CSS--')[0].trim();
  out.push(`===== ${id} ${idx[i][1]} =====`);
  out.push(struct);
  out.push('');
}
fs.writeFileSync(path.join(SPEC, 'all-struct.txt'), out.join('\n'), 'utf8');
console.log('ok');
