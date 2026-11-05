#!/usr/bin/env node
/**
 * 行情基线校验 —— 保证 RN `src/data/quotes.ts` 与权威基线表 `scripts/quote-baseline.json`
 * **逐字段一致**，且该基线表与原型 `index.html` 的 `q()` 登记自洽。
 *
 * ⚠️ 为什么必须校验（历史教训）：
 *   原型 `index.html` 的 `tick()` 每 1500ms 用 `Math.random()` 改价，
 *   而 `组件` 目录下的静态金标页是**某一次 tick 之后的快照**。
 *   一旦 RN 用错了基线，**所有含行情的页面**都会整体偏移，
 *   且症状分散在多个页面上，极难定位。
 *
 * 权威基线（`scripts/quote-baseline.json`）：
 *      p    = 金标页快照价（视觉验收基准）
 *      prev = `index.html` 基线的 `p - chg`（原型昨收基准）
 *
 * 用法：node scripts/check-quote-baseline.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* ------------------------------------------------------------------ *
 * 1. 权威基线表
 * ------------------------------------------------------------------ */
const baselinePath = path.join(ROOT, 'scripts/quote-baseline.json');
if (!fs.existsSync(baselinePath)) {
  console.error('❌ 缺少 scripts/quote-baseline.json，请先运行：node scripts/gen-quote-baseline.mjs');
  process.exit(1);
}
const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));

/* ------------------------------------------------------------------ *
 * 2. 原型 `index.html` 的 `q()` 登记 —— 校验基线表的 `prev` 来源
 * ------------------------------------------------------------------ */
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const Q_RE = /q\('([^']+)','([^']*)',([-\d.]+),([-\d.]+),'(CN|HK|US)'(?:,\{([^}]*)\})?\)/g;
const proto = new Map();
let m;
while ((m = Q_RE.exec(html))) {
  const [, code, name, p, chg, mkt, opts] = m;
  const optsStr = opts ?? '';
  const dMatch = /d\s*:\s*(\d+)/.exec(optsStr);
  proto.set(code, {
    name,
    p: Number(p),
    chg: Number(chg),
    prev: Number((Number(p) - Number(chg)).toFixed(6)),
    mkt,
    d: dMatch ? Number(dMatch[1]) : 2,
  });
}

const problems = [];

/* ------------------------------------------------------------------ *
 * 3. 基线表 vs 原型
 * ------------------------------------------------------------------ */
for (const [code, b] of Object.entries(baseline)) {
  const p = proto.get(code);
  if (!p) {
    problems.push(`❌ 基线表含原型没有的行情：${code}`);
    continue;
  }
  if (b.name !== p.name) {
    problems.push(`❌ ${code} 名称：基线表「${b.name}」 vs 原型「${p.name}」`);
  }
  if (b.prev !== p.prev) {
    problems.push(`❌ ${code}（${b.name}）昨收：基线表 ${b.prev} vs 原型基线 ${p.prev}`);
  }
  if (Math.abs(b.chg - (b.p - b.prev)) > 1e-6) {
    problems.push(`❌ ${code}（${b.name}）涨跌额不自洽：${b.chg} ≠ ${b.p} - ${b.prev}`);
  }
}

/* ------------------------------------------------------------------ *
 * 4. RN `src/data/quotes.ts` vs 基线表
 * ------------------------------------------------------------------ */
const ts = fs.readFileSync(path.join(ROOT, 'src/data/quotes.ts'), 'utf8');
const RN_RE = /q\('([^']+)',\s*'([^']*)',\s*([-\d.]+),\s*([-\d.]+),\s*'(CN|HK|US)'(?:,\s*\{([^}]*)\})?/g;
const rn = new Map();
while ((m = RN_RE.exec(ts))) {
  const [, code, name, p, chg, mkt, opts] = m;
  const optsStr = opts ?? '';
  const prevMatch = /prev\s*:\s*([-\d.]+)/.exec(optsStr);
  rn.set(code, {
    name,
    p: Number(p),
    chg: Number(chg),
    prev: prevMatch ? Number(prevMatch[1]) : null,
    mkt,
  });
}

for (const [code, b] of Object.entries(baseline)) {
  const r = rn.get(code);
  if (!r) {
    problems.push(`❌ RN 缺少行情：${code}（${b.name}）`);
    continue;
  }
  if (r.name !== b.name) {
    problems.push(`❌ ${code} 名称不一致：基线表「${b.name}」 vs RN「${r.name}」`);
  }
  if (r.p !== b.p) {
    problems.push(`❌ ${code}（${b.name}）最新价不一致：基线表 ${b.p} vs RN ${r.p}`);
  }
  if (r.chg !== b.chg) {
    problems.push(`❌ ${code}（${b.name}）涨跌额不一致：基线表 ${b.chg} vs RN ${r.chg}`);
  }
  if (r.prev === null) {
    problems.push(`❌ ${code}（${b.name}）RN 未显式传入 prev（会与金标页涨跌幅对不上）`);
  } else if (r.prev !== b.prev) {
    problems.push(`❌ ${code}（${b.name}）昨收不一致：基线表 ${b.prev} vs RN ${r.prev}`);
  }
  if (r.mkt !== b.mkt) {
    problems.push(`❌ ${code}（${b.name}）市场不一致：基线表 ${b.mkt} vs RN ${r.mkt}`);
  }
}
for (const code of rn.keys()) {
  if (!baseline[code]) problems.push(`❌ RN 多出行情：${code}`);
}

/* ------------------------------------------------------------------ *
 * 5. 报告
 * ------------------------------------------------------------------ */
console.log(
  `权威基线 ${Object.keys(baseline).length} 条 / 原型 ${proto.size} 条 / RN ${rn.size} 条`,
);
if (!problems.length) {
  console.log('✅ 行情基线三方一致（原型 index.html ≡ quote-baseline.json ≡ src/data/quotes.ts）');
  process.exit(0);
}
console.log(`\n发现 ${problems.length} 处不一致：`);
for (const p of problems) console.log('  ' + p);
process.exit(1);
