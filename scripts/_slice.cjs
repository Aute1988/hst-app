const fs = require('fs');
const t = fs.readFileSync('index.html', 'utf8');
const a = t.indexOf('id="p-open"');
console.log(t.slice(a - 2500, a + 2500));
