/** 提取所有原型 HTML 页面里的 `.grid` 宫格项 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dirs = process.argv.slice(2);

for (const dir of dirs) {
  const full = path.join(ROOT, dir);
  if (!fs.existsSync(full)) continue;
  for (const f of fs.readdirSync(full).filter((x) => x.endsWith('.html'))) {
    const s = fs.readFileSync(path.join(full, f), 'utf8');
    const i = s.indexOf('<body');
    if (i < 0) continue;
    const b = s.slice(i).replace(/<script[\s\S]*?<\/script>/g, '');
    const re = /<div class="grid[^>]*>([\s\S]*?)<\/div>(?=\s*(?:<div class="dots|<div class="blk|<div class="[^"]*"\s*style))/g;
    const found = [];
    let m;
    while ((m = re.exec(b))) {
      const labels = [...m[1].matchAll(/<span>([^<]*)<\/span>/g)].map((x) => x[1]);
      if (labels.length) found.push(labels);
    }
    if (!found.length) continue;
    found.forEach((labels, idx) => {
      console.log(`${dir}/${f}  [grid${found.length > 1 ? idx : ''}]  ${labels.length}项: ${labels.join(', ')}`);
    });
  }
}
