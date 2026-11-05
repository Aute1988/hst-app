const fs = require('fs');
const src = fs.readFileSync('src/screens/AuthScreen.tsx', 'utf8');
let s = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
const re = /<(\/?)([A-Za-z][A-Za-z0-9_.]*)((?:[^<>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
let stack = [];
let m;
while ((m = re.exec(s))) {
  const line = s.slice(0, m.index).split('\n').length;
  if (m[4] === '/') continue;
  if (m[1] === '/') {
    const t = stack.pop();
    if (!t || t.tag !== m[2]) console.log('MISMATCH line', line, 'close', m[2], 'open was', t && t.tag, 'opened at', t && t.line);
  } else {
    stack.push({ tag: m[2], line });
  }
}
console.log('remaining', stack);
