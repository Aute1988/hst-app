import fs from 'node:fs';
const h = fs.readFileSync('index.html', 'utf8');
const i = h.indexOf('id="p-me"');
console.log(h.slice(i - 100, i + 1600).replace(/></g, '>\n<'));
