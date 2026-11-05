import fs from 'fs';
import path from 'path';

const root = path.resolve('组件');
const files = [];
const walk = (d) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith('.html')) files.push(p);
  }
};
walk(root);

const re = /data-k="(SH|SZ|CYB|KC50)"[\s\S]{0,220}?data-c="\1">([^<]*)</g;
for (const f of files) {
  const t = fs.readFileSync(f, 'utf8');
  let m;
  const hits = [];
  while ((m = re.exec(t))) hits.push(`${m[1]}=${m[2]}`);
  if (hits.length) console.log(path.relative(process.cwd(), f), '|', hits.join(' ; '));
}
