/** 把 proto-page.mjs 抽取的 JSON 打印成可读树。 */
import fs from 'node:fs';

const j = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const showStyle = process.argv[3] === 'style';

for (const n of j.nodes) {
  const t = n.text ? ` "${n.text}"` : '';
  let line = `${n.tag}${n.cls ? '.' + n.cls.split(/\s+/).join('.') : ''}${t}`;
  if (showStyle) {
    const s = n.style;
    line +=
      '\n' +
      `    display=${s.display} fd=${s.flexDirection} ai=${s.alignItems} ji=${s.justifyContent} gap=${s.gap}` +
      `\n    gt=${s.gridTemplateColumns} pad=${s.padding} mar=${s.margin} w=${s.width} h=${s.height}` +
      `\n    fs=${s.fontSize} fw=${s.fontWeight} color=${s.color} lh=${s.lineHeight} ls=${s.letterSpacing} op=${s.opacity}` +
      `\n    bg=${s.backgroundColor} br=${s.borderRadius} bd=${s.border} sh=${s.boxShadow}` +
      `\n    pos=${s.position} ta=${s.textAlign} of=${s.overflow} flex=${s.flex}`;
  }
  console.log(line);
}
