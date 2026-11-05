import fs from 'node:fs';
const s = fs.readFileSync('20261102.html', 'utf8');
const i = s.indexOf('id="newsBody"');
console.log(s.slice(i - 800, i + 2000));
