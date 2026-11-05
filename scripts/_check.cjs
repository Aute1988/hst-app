const fs = require('fs');
const path = require('path');
function walk(d, a = []) {
  for (const f of fs.readdirSync(d)) {
    const fp = path.join(d, f);
    if (fs.statSync(fp).isDirectory()) walk(fp, a);
    else if (fp.endsWith('.ts') || fp.endsWith('.tsx')) a.push(fp);
  }
  return a;
}
const files = walk('src');
const all = files.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
console.log('files', files.length, 'chars', all.length);
const needles = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const miss = needles.filter((n) => !all.includes(n));
console.log('MISSING(' + miss.length + '/' + needles.length + '):\n' + miss.join('\n'));
