import fs from 'node:fs';
const files = process.argv.slice(2);
for (const f of files) {
  const t = fs.readFileSync(f, 'utf8');
  const i = t.indexOf('<div id="app"');
  console.log('##### ' + f);
  console.log(t.slice(i, i + 7000));
  console.log('\n');
}
