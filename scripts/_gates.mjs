import fs from 'node:fs';
const t = fs.readFileSync('C:/Users/Administrator/Downloads/Telegram Desktop/index.html', 'utf8');
const re = /F\.([^\s=]+)\s*=\s*(?:\([^)]*\)|[a-zA-Z_$][\w$]*)\s*=>\s*\{([^}]{0,400})/g;
let m;
while ((m = re.exec(t))) {
  const name = m[1];
  const body = m[2];
  let gate = 'NONE';
  if (/needAcct\(\)/.test(body)) gate = 'needAcct';
  else if (/needLogin\(\)/.test(body)) gate = 'needLogin';
  console.log(gate.padEnd(10), name, '|', body.slice(0, 90).replace(/\s+/g, ' '));
}
