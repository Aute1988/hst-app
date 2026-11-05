/** 精简打印 _rn-find 的结果（只保留有意义的祖先） */
import fs from 'node:fs';
const raw = fs.readFileSync(process.argv[2] || '.tmp-rnfind.json', 'utf8').replace(/^\uFEFF/, '');
const arr = JSON.parse(raw);
if (!Array.isArray(arr)) { console.log(arr); process.exit(0); }
const KEYS = ['fontSize','fontWeight','color','backgroundColor','backgroundImage','borderRadius','borderWidth','borderColor','padding','margin','gap','display','flexDirection','width','height','letterSpacing','lineHeight','textAlign','justifyContent','alignItems','boxShadow'];
let last = null;
for (const n of arr) {
  const s = KEYS.map((k) => `${k}=${n[k]}`).join(' ');
  if (s === last) continue;
  last = s;
  console.log(`${n.tag}${n.cls ? '.' + n.cls.split(' ').join('.') : ''} rect=${JSON.stringify(n.rect)}`);
  console.log('  ' + s + (n.text ? '  TXT=' + JSON.stringify(n.text) : ''));
}
