// 批量提取原型页面的关键计算样式，用于 1:1 核查
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GROUPS = [
  '组件/市场',
  '组件/功能页',
  '组件/详情',
  '组件/我的',
  '组件/自选',
  '组件/资讯',
  '组件/资产',
  '组件/开户',
  '组件/导航',
  '组件/弹层',
  '组件/启动',
];

const out = [];
for (const g of GROUPS) {
  const dir = path.join(ROOT, g);
  if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.html'))) {
    const html = fs.readFileSync(path.join(dir, f), 'utf8');
    const classes = new Set();
    const re = /class="([^"]+)"/g;
    let m;
    while ((m = re.exec(html))) {
      m[1].split(/\s+/).forEach((c) => c && classes.add(c));
    }
    out.push({ file: `${g}/${f}`, classes: [...classes].sort() });
  }
}
fs.writeFileSync(
  path.join(ROOT, 'scripts/prototype-classes.json'),
  JSON.stringify(out, null, 1),
);
console.log(`导出 ${out.length} 个原型页面的 class 清单`);
