/** 从 .tmp-ipo.txt 中提取 RN 侧关键信息（文本节点 + 样式） */
import fs from 'node:fs';
const t = fs.readFileSync('.tmp-ipo.txt', 'utf8');
const i = t.indexOf('=== RN');
const rnPart = t.slice(i);
const arr = JSON.parse(rnPart.slice(rnPart.indexOf('[')));
for (const n of arr) {
  if (n.depth > 4) continue;
  console.log(
    `${'  '.repeat(n.depth)}${n.tag}.${n.cls} ${JSON.stringify(n.rect)} fs=${n.fontSize} fw=${n.fontWeight} c=${n.color} bg=${n.backgroundColor} br=${n.borderRadius} bw=${n.borderWidth} bc=${n.borderColor} pad=${n.padding} mar=${n.margin} disp=${n.display} ${n.text ? 'TXT=' + JSON.stringify(n.text) : ''}`
  );
}
