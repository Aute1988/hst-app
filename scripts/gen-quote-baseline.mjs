#!/usr/bin/env node
/**
 * 生成权威行情基线表 `scripts/quote-baseline.json`。
 *
 * ⚠️ 背景（重要）：
 *   原型 `index.html` 的 `tick()` 每 1500ms 用 `Math.random()` 改写价格，
 *   而 `组件` 目录下静态金标页是**某一次 tick 之后的快照**
 *   （例：`300750` 金标 `388.61` = 基线 `388.60` 跳动一次的结果）。
 *
 *   所以「金标页价格」是随机快照，而「`index.html` 源码的 `q()` 基线」才是
 *   真正的价格基准。两者不一致会导致**所有含行情的页面都无法通过 1:1 验收**。
 *
 * ✅ 本项目采用的唯一权威基线（golden baseline）：
 *      p    = 金标页快照价（金标页的**视觉验收基准**）
 *      prev = `index.html` 基线的 `p - chg`（原型的昨收基准）
 *
 *   该组合与金标页里展示的涨跌幅**完全自洽**（例：300750 `(388.61-378.74)/378.74`
 *   = `+2.61%`，与金标页 `<em class="tdh-pc">+2.61%</em>` 一致）。
 *
 * 用法：node scripts/gen-quote-baseline.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* 1. 原型 `index.html` 的 `q()` 登记 —— 提供权威 `prev` */
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const Q_RE = /q\('([^']+)','([^']*)',([-\d.]+),([-\d.]+),'(CN|HK|US)'(?:,\{([^}]*)\})?\)/g;
const base = new Map();
let m;
while ((m = Q_RE.exec(html))) {
  const [, code, name, p, chg, mkt, opts] = m;
  const optsStr = opts ?? '';
  const dMatch = /d\s*:\s*(\d+)/.exec(optsStr);
  base.set(code, {
    code,
    name,
    baseP: Number(p),
    baseChg: Number(chg),
    prev: Number((Number(p) - Number(chg)).toFixed(6)),
    mkt,
    d: dMatch ? Number(dMatch[1]) : 2,
    idx: /idx\s*:\s*1/.test(optsStr),
    live: mkt !== 'US',
  });
}

/* 2. 金标页快照价 */
const golden = new Map();
const GOLDEN_DIRS = [
  '组件/功能页',
  '组件/市场',
  '组件/资产',
  '组件/自选',
  '组件/弹层',
  '组件/详情',
];
for (const d of GOLDEN_DIRS) {
  const dir = path.join(ROOT, d);
  if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.html')) continue;
    const s = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const mm of s.matchAll(/data-p="([\w.]+)"[^>]*>([\d.]+)</g)) {
      const k = mm[1];
      const v = Number(mm[2]);
      if (golden.has(k) && golden.get(k) !== v) {
        console.error(`⚠️ 金标页价格冲突 ${k}: ${golden.get(k)} vs ${v} (${d}/${f})`);
      }
      golden.set(k, v);
    }
  }
}

/* 3. 合成权威表 */
const out = {};
for (const [code, b] of base) {
  const p = golden.has(code) ? golden.get(code) : b.baseP;
  out[code] = {
    name: b.name,
    mkt: b.mkt,
    d: b.d,
    idx: b.idx,
    live: b.live,
    /** 权威最新价（金标快照） */
    p,
    /** 权威昨收（原型基线 p - chg） */
    prev: b.prev,
    /** 权威涨跌额 */
    chg: Number((p - b.prev).toFixed(6)),
  };
}

const target = path.join(ROOT, 'scripts/quote-baseline.json');
fs.writeFileSync(target, JSON.stringify(out, null, 2) + '\n', 'utf8');

console.log(`✅ 已生成 ${path.relative(ROOT, target)}（${Object.keys(out).length} 条）`);
console.log('\ncode      p          prev       chg        pct');
for (const [code, v] of Object.entries(out)) {
  const pct = ((v.chg / v.prev) * 100).toFixed(2);
  console.log(
    `${code.padEnd(10)}${String(v.p).padEnd(11)}${String(v.prev).padEnd(11)}` +
      `${String(v.chg).padEnd(11)}${pct}%`,
  );
}
