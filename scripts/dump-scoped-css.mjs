import fs from 'node:fs';
import path from 'node:path';

const SPEC = '.tmp-spec';
const idx = fs.readFileSync(path.join(SPEC, '_index.txt'), 'utf8').trim().split('\n').map((l) => l.split('\t'));

for (let i = 0; i < 84; i++) {
  const id = String(i).padStart(2, '0');
  const md = fs.readFileSync(path.join(SPEC, id + '.md'), 'utf8');
  const struct = (md.split('--STRUCT--')[1] || '').split('--CSS--')[0];
  const css = (md.split('--CSS--')[1] || '').trim();
  const classes = new Set();
  for (const m of struct.matchAll(/\.([a-zA-Z][\w-]*)/g)) classes.add(m[1]);

  // 保留最后生效的定义（同选择器后者覆盖前者）
  const final = new Map();
  for (const r of css.split('\n')) {
    if (!r.includes('{')) continue;
    const sel = r.split('{')[0].trim();
    if (sel.includes('#app[data-theme') || sel.includes(':is(')) continue;
    const hits = [...sel.matchAll(/\.([a-zA-Z][\w-]*)/g)].some((m) => classes.has(m[1]));
    if (!hits) continue;
    final.set(sel, r);
  }
  console.log(`===== ${id} ${idx[i][1]} =====`);
  console.log([...final.values()].join('\n'));
  console.log('');
}
