/**
 * 建立「原型页面 ↔ RN 页面」对照清单。
 *
 * 权威来源：**运行期** `index.html`（第四轮审计已确立：静态快照过期）。
 * - 原型页面 = `F.xxx` 函数 + `openFeat` 路由表
 * - RN 页面   = `src/navigation/routes.ts` 的路由 + `src/screens/*.tsx`
 *
 * 用法: node scripts/page-map.mjs > .tmp-page-map.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

/** 原型侧：`F.名称=` 或 `F['名称']=` */
const protoFns = [...html.matchAll(/F\.([一-龥A-Za-z0-9_]+)\s*=/g)].map((m) => m[1]);
/** 原型侧：`openFeat('X'` 路由表 */
const openFeat = [...html.matchAll(/openFeat\(\s*'([^']+)'/g)].map((m) => m[1]);
/** 原型侧：`F.xxx` 中的功能页（fpage 调用） */
const fpageCalls = [...html.matchAll(/fpage\(\s*'([^']+)'/g)].map((m) => m[1]);

const uniq = (a) => [...new Set(a)];

const routesSrc = fs.readFileSync(path.join(ROOT, 'src', 'navigation', 'routes.ts'), 'utf8');
const rnRoutes = uniq(
  [...routesSrc.matchAll(/^\s{2}(\w+):\s*undefined/gm)].map((m) => m[1]),
);

const screensDir = path.join(ROOT, 'src', 'screens');
const rnScreens = fs
  .readdirSync(screensDir)
  .filter((f) => f.endsWith('.tsx'))
  .map((f) => f.replace(/\.tsx$/, ''));

const out = {
  protoFeaturePages: uniq(fpageCalls),
  protoOpenFeat: uniq(openFeat),
  protoFFns: uniq(protoFns),
  rnRoutes,
  rnScreens,
};
fs.writeFileSync(path.join(ROOT, '.tmp-page-map.json'), JSON.stringify(out, null, 2), 'utf8');

console.log(`原型 fpage 功能页: ${out.protoFeaturePages.length}`);
console.log(`原型 openFeat 目标: ${out.protoOpenFeat.length}`);
console.log(`原型 F.* 函数: ${out.protoFFns.length}`);
console.log(`RN 路由: ${out.rnRoutes.length}`);
console.log(`RN 屏幕组件: ${out.rnScreens.length}`);
console.log('\n--- openFeat 目标 ---');
console.log(out.protoOpenFeat.join(' | '));
