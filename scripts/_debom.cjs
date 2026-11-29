/**
 * 临时 —— 去掉 UTF-8 BOM
 * 用法：node scripts/_debom.cjs <file...>
 */
const fs = require('node:fs');

let n = 0;
for (const f of process.argv.slice(2)) {
  const buf = fs.readFileSync(f);
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    fs.writeFileSync(f, buf.slice(3));
    console.log(`✅ 去 BOM：${f}`);
    n++;
  } else {
    console.log(`— 无 BOM：${f}`);
  }
}
console.log(`共处理 ${n} 个`);
