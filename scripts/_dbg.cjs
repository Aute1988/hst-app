const fs = require('fs');
const s = fs.readFileSync('scripts/audit-page.mjs', 'utf8');
const EXTRACT = s.match(/const EXTRACT = `([\s\S]*?)`;/)[1];
const ROOTFN = `const subs = document.querySelectorAll('#app .sub');
     if (!subs.length) return null;
     const last = subs[subs.length - 1];
     return last.querySelector('.fbody') || last;`;
const expr = EXTRACT.replace('__ROOTFN__', ROOTFN);
expr.split('\n').forEach((l, i) => {
  const n = i + 1;
  if (n >= 45 && n <= 76) console.log(String(n).padStart(3), l);
});
