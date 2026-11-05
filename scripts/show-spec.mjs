import fs from 'node:fs';
import path from 'node:path';

const ids = process.argv.slice(2);
const SPEC = '.tmp-spec';
const idx = fs.readFileSync(path.join(SPEC, '_index.txt'), 'utf8').trim().split('\n').map((l) => l.split('\t'));

for (const raw of ids) {
  const i = Number(raw);
  const id = String(i).padStart(2, '0');
  const md = fs.readFileSync(path.join(SPEC, id + '.md'), 'utf8');
  const struct = (md.split('--STRUCT--')[1] || '').split('--CSS--')[0];
  const css = (md.split('--CSS--')[1] || '').trim();
  const text = (md.split('--TEXT--')[1] || '').split('--STRUCT--')[0].trim();
  const classes = new Set();
  for (const m of struct.matchAll(/\.([a-zA-Z][\w-]*)/g)) classes.add(m[1]);
  const rules = css
    .split('\n')
    .filter((r) => {
      if (!r.includes('{')) return false;
      const sel = r.split('{')[0];
      if (sel.includes('#app[data-theme') || sel.includes(':is(')) return false;
      return [...sel.matchAll(/\.([a-zA-Z][\w-]*)/g)].some((m) => classes.has(m[1]));
    });
  console.log(`===== ${id} ${idx[i][1]} =====`);
  console.log('--TEXT--');
  console.log(text);
  console.log('--STRUCT--');
  console.log(struct.trim());
  console.log('--CSS--');
  console.log(rules.join('\n'));
  console.log('');
}
