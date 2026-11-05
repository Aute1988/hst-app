// 检查 RN 运行时是否支持 mask / maskImage 样式
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\//, '')), '..');
const RN = path.join(ROOT, 'node_modules/react-native');

const hits = [];
function walk(dir) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    if (e.name === 'node_modules') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(js|ts|tsx)$/.test(e.name)) {
      try {
        const t = fs.readFileSync(p, 'utf8');
        if (/maskImage|WebkitMask|experimental_mask/.test(t)) hits.push(p);
      } catch {}
    }
  }
}
walk(RN);
console.log(`RN 源码中提到 mask 的文件数：${hits.length}`);
hits.slice(0, 30).forEach((h) => console.log(' -', path.relative(ROOT, h)));
