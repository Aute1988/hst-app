/**
 * 比对原型运行期 `GI` 图标表 ↔ RN `src/icons/generated/` 的**图形几何**。
 *
 * 判定方式：
 *   1. 提取原型 SVG 的子元素序列（标签 + 关键属性）
 *   2. 提取 RN 组件 JSX 的子元素序列（标签 + 关键属性）
 *   3. 规范化后逐项比较
 *
 * 用法: node scripts/icon-audit.mjs [.tmp-gi-extract.json]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GI_FILE = process.argv[2] ?? path.join(ROOT, '.tmp-gi-extract.json');
const RN_DIR = path.join(ROOT, 'src', 'icons', 'generated');

const gi = JSON.parse(fs.readFileSync(GI_FILE, 'utf8'));

/** 原型类 → RN prop 映射（与 convert-svg-icons.mjs 的 CLASS_SEMANTIC 对齐） */
const CLASS_SEMANTIC = {
  a1: { fill: 'icR' },
  a2: { fill: 'icG' },
  w: { fill: 'icW' },
  ring: { stroke: 'icW', strokeWidth: '1.8' },
  sw: {
    fill: 'none',
    stroke: 'icW',
    strokeWidth: '2',
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  },
  s: {
    fill: 'none',
    stroke: 'color',
    strokeWidth: '2.6',
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  },
  sa1: {
    fill: 'none',
    stroke: 'icR',
    strokeWidth: '2.6',
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  },
  sa2: {
    fill: 'none',
    stroke: 'icG',
    strokeWidth: '2.6',
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  },
};

/** CSS 属性名 → RN prop 名 */
const CSS_PROP_MAP = {
  'font-size': 'fontSize',
  'font-weight': 'fontWeight',
  'text-anchor': 'textAnchor',
  'stroke-width': 'strokeWidth',
  'stroke-linecap': 'strokeLinecap',
  'stroke-linejoin': 'strokeLinejoin',
  'fill-rule': 'fillRule',
  'stop-color': 'stopColor',
  'stop-opacity': 'stopOpacity',
  'letter-spacing': 'letterSpacing',
  'dominant-baseline': 'alignmentBaseline',
};

/** 解析内联 style="a:b;c:d" */
function parseInlineStyle(s) {
  const out = {};
  if (!s) return out;
  for (const decl of String(s).split(';')) {
    const i = decl.indexOf(':');
    if (i < 0) continue;
    const k = decl.slice(0, i).trim();
    const v = decl.slice(i + 1).trim();
    if (k) out[CSS_PROP_MAP[k] ?? k] = v;
  }
  return out;
}

/** 从原型 SVG 抽出子元素序列 */
function protoElems(svg) {
  const out = [];
  const inner = svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  // 去掉 <style>
  const body = inner.replace(/<style[\s\S]*?<\/style>/g, '');
  const re = /<(rect|circle|path|text|ellipse|line|polyline|polygon|g)\b([^>]*?)\/?>/g;
  let m;
  while ((m = re.exec(body))) {
    const tag = m[1];
    const attrs = m[2] || '';
    const get = (n) => {
      const r = new RegExp(`(?:^|[\\s"'])${n}\\s*=\\s*"([^"]*)"`);
      const mm = attrs.match(r);
      return mm ? mm[1] : undefined;
    };
    const cls = (get('class') ?? '').split(/\s+/).filter(Boolean);
    const item = { tag };
    // 几何属性（顺序无关，作为 key）
    const geo = [];
    for (const a of [
      'x', 'y', 'width', 'height', 'rx', 'ry', 'cx', 'cy', 'r',
      'd', 'x1', 'y1', 'x2', 'y2', 'font-size', 'text-anchor',
    ]) {
      const v = get(a);
      if (v !== undefined) geo.push(`${CSS_PROP_MAP[a] ?? a}=${v}`);
    }
    item.geo = geo.join(' ');
    // 样式层叠：呈现属性(最低) → 类规则 → 内联 style(最高)
    const style = {};
    const fill = get('fill');
    const stroke = get('stroke');
    const strokeWidth = get('stroke-width');
    const fontWeight = get('font-weight');
    if (fill) style.fill = fill === 'currentColor' ? 'color' : fill;
    if (stroke) style.stroke = stroke === 'currentColor' ? 'color' : stroke;
    if (strokeWidth) style.strokeWidth = strokeWidth;
    if (fontWeight) style.fontWeight = fontWeight;
    for (const c of cls) {
      const sem = CLASS_SEMANTIC[c];
      if (sem) Object.assign(style, sem);
    }
    Object.assign(style, parseInlineStyle(get('style')));
    // 归一
    const norm = {};
    for (const [k, v] of Object.entries(style)) {
      if (k === 'fill' && v === 'currentColor') norm[k] = 'color';
      else if (k === 'stroke' && v === 'currentColor') norm[k] = 'color';
      else norm[k] = v;
    }
    item.style = norm;
    out.push(item);
  }
  return out;
}

/** 从 RN 组件 JSX 抽出子元素序列 */
function rnElems(tsx) {
  const out = [];
  const body = tsx.split('</Svg>')[0];
  const re = /<(Rect|Circle|Path|Text|TSpan|Ellipse|Line|Polyline|Polygon|G)\b([^>]*?)\/?>/g;
  let m;
  while ((m = re.exec(body))) {
    const tag = m[1].toLowerCase();
    const attrs = m[2] || '';
    const get = (n) => {
      const r = new RegExp(`(?:^|[\\s"'])${n}\\s*=\\s*\\{([^}]*)\\}`);
      const mm = attrs.match(r);
      if (mm) return mm[1].replace(/^'|'$/g, '');
      const r2 = new RegExp(`(?:^|[\\s"'])${n}\\s*=\\s*"([^"]*)"`);
      const m2 = attrs.match(r2);
      return m2 ? m2[1] : undefined;
    };
    const geo = [];
    for (const a of ['x', 'y', 'width', 'height', 'rx', 'ry', 'cx', 'cy', 'r', 'd', 'x1', 'y1', 'x2', 'y2', 'fontSize', 'textAnchor']) {
      const v = get(a);
      if (v !== undefined) geo.push(`${a}=${v}`);
    }
    const style = {};
    for (const a of ['fill', 'stroke', 'strokeWidth', 'strokeLinecap', 'strokeLinejoin', 'fontWeight']) {
      const v = get(a);
      if (v !== undefined) style[a] = v;
    }
    out.push({ tag, geo: geo.join(' '), style });
  }
  return out;
}

/** 归一化：把语义 token 名统一 */
function normStyle(s) {
  return Object.entries(s)
    .map(([k, v]) => `${k}=${v}`)
    .sort()
    .join(' ');
}

const report = [];
/**
 * 组件名消歧：同名 SVG 出现在多个目录时，转换器加目录前缀
 * （`图标/功能图标` → `Func`，`图标/通用图标` → `Common`）。
 */
const DIR_PREFIX = {
  Logo: 'Logo',
  功能图标: 'Func',
  国旗: 'Flag',
  底部导航: 'Tab',
  插画: 'Illu',
  通用图标: 'Common',
};

/** 在 RN 目录里找出与原型图标名对应的组件文件 */
function findComponent(name) {
  const direct = path.join(RN_DIR, `${name}.tsx`);
  if (fs.existsSync(direct)) return direct;
  for (const prefix of Object.values(DIR_PREFIX)) {
    const f = path.join(RN_DIR, `${prefix}${name}.tsx`);
    if (fs.existsSync(f)) return f;
  }
  return null;
}

for (const [name, svg] of Object.entries(gi)) {
  const file = findComponent(name);
  if (!file) {
    report.push({ name, status: 'MISSING' });
    continue;
  }
  const tsx = fs.readFileSync(file, 'utf8');
  const p = protoElems(svg);
  const r = rnElems(tsx);
  const diffs = [];
  if (p.length !== r.length) {
    diffs.push(`元素数 ${p.length} vs ${r.length}`);
  }
  const n = Math.min(p.length, r.length);
  for (let i = 0; i < n; i++) {
    if (p[i].tag !== r[i].tag) diffs.push(`[${i}] 标签 ${p[i].tag} vs ${r[i].tag}`);
    if (p[i].geo !== r[i].geo) diffs.push(`[${i}] 几何 "${p[i].geo}" vs "${r[i].geo}"`);
    const ps = normStyle(p[i].style);
    const rs = normStyle(r[i].style);
    if (ps !== rs) diffs.push(`[${i}] 样式 "${ps}" vs "${rs}"`);
  }
  report.push({ name, status: diffs.length ? 'DIFF' : 'OK', diffs });
}

const ok = report.filter((r) => r.status === 'OK');
console.log(`图标比对：${ok.length}/${report.length} 一致\n`);
for (const r of report) {
  if (r.status === 'OK') continue;
  console.log(`[${r.status}] ${r.name}`);
  for (const d of r.diffs ?? []) console.log(`    ${d}`);
}
