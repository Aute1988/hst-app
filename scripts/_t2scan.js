const fs = require('fs');
const s = fs.readFileSync('C:/Users/Administrator/Downloads/Telegram Desktop/index.html', 'utf8');
const keys = ['F.融资融券', 'F.大宗交易', 'F.行业', 'openSector', 'F.资产='];
for (const k of keys) {
  const i = s.indexOf(k);
  if (i < 0) { console.log('NOT FOUND', k); continue; }
  const seg = s.slice(i, i + 1600);
  const f = seg.indexOf('fhero');
  if (f < 0) { console.log('no fhero in', k); continue; }
  const t = seg.slice(f, f + 700);
  const end = t.indexOf('</div></div>');
  console.log('=== ' + k);
  console.log((end > 0 ? t.slice(0, end + 12) : t).replace(/\s+/g, ' '));
  console.log('');
}
