/** 格式化 .tmp-cmp.json 为可读对比 */
import fs from 'node:fs';
const f = process.argv[2] || '.tmp-cmp.json';
const d = JSON.parse(fs.readFileSync(f, 'utf8'));
const fmt = (arr) => {
  if (!Array.isArray(arr)) return String(arr);
  return arr
    .map((n) => {
      const keys = ['fontSize','fontWeight','color','backgroundColor','backgroundImage','borderRadius','borderWidth','borderColor','padding','margin','gap','display','flexDirection','width','height','letterSpacing','lineHeight','textAlign','gridTemplateColumns'];
      const s = keys.map((k) => `${k}=${n[k]}`).join(' ');
      return `${'  '.repeat(n.depth)}${n.tag}${n.cls ? '.' + n.cls.split(' ').join('.') : ''} rect=${JSON.stringify(n.rect)}\n${'  '.repeat(n.depth)}  ${s}${n.text ? '\n' + '  '.repeat(n.depth) + '  TXT=' + JSON.stringify(n.text) : ''}`;
    })
    .join('\n');
};
console.log('########## PROTO ' + d.protoSel + ' ##########');
console.log(fmt(d.proto));
console.log('\n########## RN ' + d.rnSel + ' ##########');
console.log(fmt(d.rn));
