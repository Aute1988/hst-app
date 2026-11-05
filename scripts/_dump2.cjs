const fs = require('fs');
const files = process.argv.slice(2);
for (const f of files) {
  const s = fs.readFileSync(f, 'utf8');
  const i = s.indexOf('<div class="g-phone">');
  console.log('===== ' + f);
  console.log(s.slice(i));
}
