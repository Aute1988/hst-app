/**
 * 宫格审计 —— 从 index.html 的 `const GRIDS={...}` 源码提取权威定义，
 * 并与 RN 端 `MarketScreen.tsx` 的 `GRIDS` 常量比对。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// 1) 原型权威定义：index.html 的 const GRIDS={...}
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const gm = html.match(/const GRIDS=\{([\s\S]*?)\n\};/);
if (!gm) {
  console.error('未找到 index.html 的 const GRIDS');
  process.exit(1);
}
const proto = {};
for (const line of gm[1].split('\n')) {
  const m = line.match(/^\s*(HK|US|CN)\s*:\s*\[([^\]]*)\]/);
  if (!m) continue;
  proto[m[1]] = m[2].split(',').map((s) => s.trim().replace(/^'|'$/g, '')).filter(Boolean);
}

// 2) RN 端定义：MarketScreen.tsx 的 const GRIDS: ... = { ... }
const rn = fs.readFileSync(path.join(ROOT, 'src/screens/MarketScreen.tsx'), 'utf8');
const rm = rn.match(/const GRIDS[\s\S]*?= \{([\s\S]*?)\n\};/);
if (!rm) {
  console.error('未找到 MarketScreen.tsx 的 const GRIDS');
  process.exit(1);
}
const rnGrids = {};
const mkRe = /(HK|US|CN)\s*:\s*\[([\s\S]*?)\n\s*\],/g;
let m2;
while ((m2 = mkRe.exec(rm[1]))) {
  rnGrids[m2[1]] = [...m2[2].matchAll(/label:\s*'([^']+)'/g)].map((x) => x[1]);
}

const MK = { CN: 'A股', HK: '港股', US: '美股' };
let diff = 0;

for (const k of ['CN', 'HK', 'US']) {
  const p = proto[k] || [];
  const r = rnGrids[k] || [];
  console.log(`\n=== ${MK[k]} (${k}) ===`);
  console.log(`  原型 (${p.length}): ${p.join(', ')}`);
  console.log(`  RN   (${r.length}): ${r.join(', ')}`);
  if (JSON.stringify(p) === JSON.stringify(r)) {
    console.log('  ✓ 一致');
  } else {
    diff++;
    console.log('  ✗ 不一致');
    const extra = r.filter((x) => !p.includes(x));
    const missing = p.filter((x) => !r.includes(x));
    if (extra.length) console.log(`    RN 多出: ${extra.join(', ')}`);
    if (missing.length) console.log(`    RN 缺少: ${missing.join(', ')}`);
    if (!extra.length && !missing.length) {
      console.log('    项目相同但顺序不同');
      for (let i = 0; i < Math.max(p.length, r.length); i++) {
        if (p[i] !== r[i]) console.log(`    位置 ${i + 1}: 原型=${p[i]} RN=${r[i]}`);
      }
    }
  }
}

console.log(diff === 0 ? '\n✓ 三个市场宫格全部一致' : `\n✗ ${diff} 个市场的宫格不一致`);
process.exit(diff === 0 ? 0 : 1);
