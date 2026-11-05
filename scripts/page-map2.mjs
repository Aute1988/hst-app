/**
 * 建立「84 个原型页面 ↔ RN 路由」的对照表。
 * 输出 .tmp/page-map.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* ---- 1. 枚举所有原型页 ---- */
const protoDir = path.join(ROOT, '组件');
const pages = [];
function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith('.html')) {
      const rel = path.relative(ROOT, p).replace(/\\/g, '/');
      pages.push({
        file: rel,
        no: parseInt(e.name.slice(0, 2), 10),
        name: e.name.replace(/^\d+_/, '').replace(/\.html$/, ''),
        dir: path.relative(protoDir, path.dirname(p)).replace(/\\/g, '/'),
      });
    }
  }
}
walk(protoDir);
pages.sort((a, b) => a.no - b.no);

/* ---- 2. 原型运行期的 F.* 函数（功能页生成器） ---- */
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const fFns = [...new Set([...html.matchAll(/F\.([一-龥A-Za-z0-9_]+)\s*=/g)].map((m) => m[1]))];
const fpageCalls = [...new Set([...html.matchAll(/fpage\(\s*'([^']+)'/g)].map((m) => m[1]))];
const openFeat = [...new Set([...html.matchAll(/openFeat\(\s*'([^']+)'/g)].map((m) => m[1]))];

/* ---- 3. RN 路由表 ---- */
const routesSrc = fs.readFileSync(path.join(ROOT, 'src', 'navigation', 'routes.ts'), 'utf8');
const rnRoutes = [...new Set([...routesSrc.matchAll(/^\s{2}(\w+):\s*undefined/gm)].map((m) => m[1]))];

/* ---- 4. featureRoutes.ts（功能名 → 路由） ---- */
let featureRoutes = {};
const frPath = path.join(ROOT, 'src', 'navigation', 'featureRoutes.ts');
if (fs.existsSync(frPath)) {
  const fr = fs.readFileSync(frPath, 'utf8');
  for (const m of fr.matchAll(/'([^']+)'\s*:\s*\{[^}]*?route:\s*'(\w+)'/g)) {
    featureRoutes[m[1]] = m[2];
  }
}

const out = { pages, fFns, fpageCalls, openFeat, rnRoutes, featureRoutes };
fs.writeFileSync(path.join(ROOT, '.tmp', 'page-map.json'), JSON.stringify(out, null, 2), 'utf8');

console.log(`原型页 ${pages.length} / RN 路由 ${rnRoutes.length}`);
console.log('\n--- 原型页清单 ---');
for (const p of pages) console.log(`${String(p.no).padStart(2, '0')} [${p.dir}] ${p.name}`);
console.log('\n--- 原型 F.* 功能生成器 ---');
console.log(fFns.join(' | '));
console.log('\n--- fpage 调用 ---');
console.log(fpageCalls.join(' | '));
console.log('\n--- RN featureRoutes ---');
console.log(JSON.stringify(featureRoutes, null, 1));
