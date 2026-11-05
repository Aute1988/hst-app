/**
 * 样式级比对 —— 按文本内容配对原型 / RN 的元素，逐项比对计算样式。
 *
 * ⚠️ **不比对 width / height**：原型 `index.html` 的手机外框是固定 500px 宽，
 *    RN Web 是 390px 视口，宽度天然不同（横向尺寸差异不是差异）。
 *
 * 用法: node scripts/style-diff.mjs <protoFile.json> <rnFile.json>
 *   （配合 scripts/dom-diff.mjs 生成的 .tmp/proto-*.json 与 .tmp/rn-*.json）
 */
import fs from 'node:fs';

const proto = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const rn = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));

/** 关注的关键样式属性（与分辨率无关） */
const PROPS = [
  'fontSize',
  'fontWeight',
  'color',
  'backgroundColor',
  'borderRadius',
  'padding',
  'margin',
  'gap',
  'flexDirection',
  'alignItems',
  'justifyContent',
  'opacity',
  'boxShadow',
];

const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();


/** 归一化 boxShadow */
function normShadow(s) {
  if (!s || s === 'none') return 'none';
  return s.replace(/rgba?\([^)]*\)/g, (m) => m.replace(/\s+/g, ''));
}

/**
 * 建立「文本 → 元素」映射。
 *
 * RNW 中 `<Text>` 渲染为 `<div dir="auto" class="css-text-...">`，其自身
 * 即承载盒模型（fontSize / padding / borderRadius / background），
 * 故直接取文本所在元素即可，无需回退到父级。
 */
function leafMap(nodes) {
  const m = new Map();
  for (const n of nodes) {
    const t = norm(n.text);
    if (!t) continue;
    if (!m.has(t)) m.set(t, n);
  }
  return m;
}

const pm = leafMap(proto);
const rm = leafMap(rn);

let issues = 0;
const seen = new Set();
for (const [text, pe] of pm) {
  const re = rm.get(text);
  if (!re) continue;
  if (seen.has(text)) continue;
  seen.add(text);
  const diffs = [];
  for (const p of PROPS) {
    let a = pe.style[p] ?? '';
    let b = re.style[p] ?? '';
    if (p === 'border') continue;
    if (p === 'boxShadow') {
      a = normShadow(a);
      b = normShadow(b);
    }
    if (a === b) continue;
    diffs.push(`    ${p}: 原型=${a} | RN=${b}`);
  }
  if (diffs.length) {
    issues += diffs.length;
    console.log(`\n【${text}】`);
    console.log(diffs.join('\n'));
  }
}
console.log(`\n共 ${issues} 处样式差异`);
