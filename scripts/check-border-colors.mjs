#!/usr/bin/env node
/**
 * 边框颜色守卫 —— 防止 RN 默认黑色边框回归。
 *
 * 背景：
 *   React Native 中 `borderTopWidth: 1` 若未同时指定 `borderTopColor`，
 *   会渲染成**纯黑**实线（RN 默认 borderColor = black），而不是浏览器里的
 *   `currentColor`。在浅色卡片上表现为一条突兀的黑色横线。
 *
 *   原型 `样式/components.css` 中所有表格/列表分隔线都用了
 *   `border-top:1px solid rgba(120,135,165,.1)`（浅灰），因此必须显式给色。
 *
 * 用法：node scripts/check-border-colors.mjs
 * 退出码：0 = 通过；1 = 发现缺色的边框。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');
const SIDES = ['Top', 'Bottom', 'Left', 'Right'];

/** 递归收集 src 下所有 .ts/.tsx */
function collect(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) collect(p, out);
    else if (/\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}

/** 解析 `StyleSheet.create({...})` 中的每个 key → 边框定义 */
function parseStyleDefs(src) {
  const defs = new Map();
  const start = src.indexOf('StyleSheet.create(');
  if (start < 0) return defs;

  let depth = 0;
  let end = start;
  for (let i = start; i < src.length; i++) {
    if (src[i] === '(') depth++;
    else if (src[i] === ')') {
      depth--;
      if (depth === 0) { end = i; break; }
    }
  }
  const block = src.slice(start, end);

  const keyRe = /(?:^|[\s,{])([A-Za-z0-9_]+)\s*:\s*\{/g;
  let m;
  while ((m = keyRe.exec(block))) {
    const bodyStart = m.index + m[0].indexOf('{');
    let d = 0;
    let bodyEnd = bodyStart;
    for (let i = bodyStart; i < block.length; i++) {
      if (block[i] === '{') d++;
      else if (block[i] === '}') { d--; if (d === 0) { bodyEnd = i; break; } }
    }
    const body = block.slice(bodyStart, bodyEnd + 1);
    const def = { widths: {}, colors: {}, genericW: null, genericC: false };
    for (const s of SIDES) {
      const wm = body.match(new RegExp(`border${s}Width\\s*:\\s*([\\d.]+)`));
      if (wm) def.widths[s] = parseFloat(wm[1]);
      if (new RegExp(`border${s}Color\\s*:`).test(body)) def.colors[s] = true;
    }
    const gw = body.match(/(?:^|[\s,{])borderWidth\s*:\s*([\d.]+)/);
    if (gw) def.genericW = parseFloat(gw[1]);
    if (/(?:^|[\s,{])borderColor\s*:/.test(body)) def.genericC = true;
    defs.set(m[1], def);
  }
  return defs;
}

/** 扫描所有 style={...}，按覆盖顺序合并边框宽度与颜色 */
function scanStyles(src, defs) {
  const issues = [];
  const lines = src.split('\n');
  const re = /style\s*=\s*\{/g;
  let um;
  while ((um = re.exec(src))) {
    const open = um.index + um[0].length - 1;
    let d = 0;
    let close = open;
    for (let i = open; i < src.length; i++) {
      if (src[i] === '{') d++;
      else if (src[i] === '}') { d--; if (d === 0) { close = i; break; } }
    }
    const expr = src.slice(open + 1, close);
    const lineNo = src.slice(0, um.index).split('\n').length;

    const widths = {};
    const colors = {};
    let genericW = null;
    let genericC = false;

    const applyObj = (o) => {
      for (const s of SIDES) {
        const wm = o.match(new RegExp(`border${s}Width\\s*:\\s*([\\d.]+)`));
        if (wm) widths[s] = parseFloat(wm[1]);
        if (new RegExp(`border${s}Color\\s*:`).test(o)) colors[s] = true;
      }
      const gw = o.match(/(?:^|[\s,{])borderWidth\s*:\s*([\d.]+)/);
      if (gw) genericW = parseFloat(gw[1]);
      if (/(?:^|[\s,{])borderColor\s*:/.test(o)) genericC = true;
    };

    // 按出现顺序取出 style 数组中的每一项（st.xxx 引用 或 对象字面量）
    const itemRe = /\bst\.([A-Za-z0-9_]+)|\{/g;
    const items = [];
    let im;
    while ((im = itemRe.exec(expr))) {
      if (im[1]) {
        items.push({ type: 'ref', key: im[1], idx: im.index });
      } else {
        let dd = 0;
        let ee = im.index;
        for (let i = im.index; i < expr.length; i++) {
          if (expr[i] === '{') dd++;
          else if (expr[i] === '}') { dd--; if (dd === 0) { ee = i; break; } }
        }
        items.push({ type: 'obj', body: expr.slice(im.index, ee + 1), idx: im.index });
        itemRe.lastIndex = ee + 1;
      }
    }
    items.sort((a, b) => a.idx - b.idx);

    for (const it of items) {
      if (it.type === 'ref') {
        const def = defs.get(it.key);
        if (!def) continue;
        for (const s of SIDES) {
          if (def.widths[s] != null) widths[s] = def.widths[s];
          if (def.colors[s]) colors[s] = true;
        }
        if (def.genericW != null) genericW = def.genericW;
        if (def.genericC) genericC = true;
      } else {
        applyObj(it.body);
      }
    }

    const missing = [];
    for (const s of SIDES) {
      const w = widths[s] || 0;
      if (w > 0 && !colors[s] && !genericC) missing.push(s);
    }
    if (genericW != null && genericW > 0 && !genericC && SIDES.every((s) => !(widths[s] > 0))) {
      missing.push('ALL');
    }
    if (missing.length) {
      issues.push({ lineNo, missing, snippet: lines[lineNo - 1].trim().slice(0, 100) });
    }
  }
  return issues;
}

const files = collect(SRC);
let total = 0;

for (const file of files) {
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  const src = fs.readFileSync(file, 'utf8');
  const defs = parseStyleDefs(src);
  const issues = scanStyles(src, defs);
  for (const it of issues) {
    total++;
    console.log(`✗ ${rel}:${it.lineNo}  缺少 border${it.missing.join('/')}Color`);
    console.log(`    ${it.snippet}`);
  }
}

if (total === 0) {
  console.log('✓ 边框颜色检查通过：所有 border 宽度均显式指定了颜色。');
  process.exit(0);
}

console.error(`\n共发现 ${total} 处「border 宽度有值但未指定颜色」，在 RN 中会渲染为纯黑实线。`);
console.error('修复方式：为对应样式补上 borderColor（表格行请用 colors.rowLine）。');
process.exit(1);
