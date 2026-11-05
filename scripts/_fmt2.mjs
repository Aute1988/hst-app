/** 从 .tmp-cmp.json 中筛选含指定文本的节点及其祖先 */
import fs from 'node:fs';
const d = JSON.parse(fs.readFileSync(process.argv[2] || '.tmp-cmp.json', 'utf8'));
const needle = process.argv[3] || '可认购';
const side = process.argv[4] || 'both';
const fmt = (n) => {
  const keys = ['fontSize','fontWeight','color','backgroundColor','backgroundImage','borderRadius','borderWidth','borderColor','padding','margin','gap','display','flexDirection','width','height','letterSpacing','lineHeight','textAlign','gridTemplateColumns','boxShadow'];
  return keys.map((k) => `${k}=${n[k]}`).join(' ');
};
for (const s of ['proto', 'rn']) {
  if (side !== 'both' && side !== s) continue;
  const arr = d[s];
  if (!Array.isArray(arr)) { console.log('## ' + s + ': ' + arr); continue; }
  const hits = arr.filter((n) => (n.text || '').includes(needle));
  console.log('########## ' + s.toUpperCase() + ' (' + d[s + 'Sel'] + ') hits=' + hits.length + ' ##########');
  for (const h of hits) {
    // 打印祖先链
    let cur = h;
    const chain = [];
    while (cur) {
      chain.push(cur);
      cur = arr.find((n) => n.depth === cur.depth - 1 && n.rect[0] <= cur.rect[0] + 1 && n.rect[0] + n.rect[2] >= cur.rect[0] + cur.rect[2] - 1);
    }
    for (const n of chain.reverse()) {
      console.log(`${'  '.repeat(n.depth)}${n.tag}${n.cls ? '.' + n.cls.split(' ').join('.') : ''} rect=${JSON.stringify(n.rect)}`);
      console.log(`${'  '.repeat(n.depth)}  ${fmt(n)}${n.text ? '  TXT=' + JSON.stringify(n.text) : ''}`);
    }
    console.log('  ---');
  }
}
