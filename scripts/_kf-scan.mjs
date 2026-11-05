import fs from 'node:fs';
const s = fs.readFileSync('20261102.html', 'utf8');
const re = /@keyframes\s+([\w-]+)\s*\{([^}]*(?:\{[^}]*\}[^}]*)*)\}/g;
let m;
while ((m = re.exec(s))) {
  console.log('@keyframes ' + m[1] + ' => ' + m[2].slice(0, 300));
  console.log('---');
}
