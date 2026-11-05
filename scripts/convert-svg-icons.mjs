#!/usr/bin/env node
/**
 * SVG -> React Native (react-native-svg) component converter.
 *
 * Input : 62 SVG files under `图标/`
 * Output: `src/icons/generated/*.tsx` - one named export component per SVG
 *
 * 关键设计（2026-10-31 第四轮审计修正）：
 *
 * 1. **严格保留 SVG 绘制顺序（paint order）**
 *    早期版本用 `Object.keys(node)` 遍历子节点，同名标签被聚成数组，
 *    导致所有 `<path>` 先绘制、`<circle>` 后绘制 —— 白色对勾被绿色圆盖住。
 *    现改用 `fast-xml-parser` 的 `preserveOrder: true`，逐节点按文档顺序输出。
 *
 * 2. **语义色不烘焙为字面量**
 *    原型 `.ic2` 的类语义（`样式/components.css` L785-791）：
 *      .a1   fill   var(--icr)   #F4511E / gold #E2502A
 *      .a2   fill   var(--icg)   #0B7A4B
 *      .w    fill   var(--icw)   #FFFFFF / dark #0F1729
 *      .ring stroke var(--icw)
 *      .sw   stroke var(--icw)
 *      .s    stroke currentColor (= --icink #14171F / dark #E8EDF5)
 *      .sa1  stroke var(--icr)
 *      .sa2  stroke var(--icg)
 *    转换器把这些映射为组件 props（`color` / `icR` / `icG` / `icW`），
 *    由 `ThemeContext` 注入真实主题值 —— 不再写死字面量。
 *
 * Usage: node scripts/convert-svg-icons.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { XMLParser } from 'fast-xml-parser';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT, '图标');
const OUT_DIR = path.join(ROOT, 'src', 'icons', 'generated');

/* ------------------------------------------------------------------ *
 * 1. inline CSS class parsing
 * ------------------------------------------------------------------ */

/** -> { className: { prop: value } } */
function parseCssClasses(cssText) {
  const map = {};
  const ruleRe = /([.#][A-Za-z0-9_-]+)\s*\{([^}]*)\}/g;
  let m;
  while ((m = ruleRe.exec(cssText))) {
    const selector = m[1];
    const decls = {};
    m[2].split(';').forEach((decl) => {
      const idx = decl.indexOf(':');
      if (idx < 0) return;
      const prop = decl.slice(0, idx).trim();
      const value = decl.slice(idx + 1).trim();
      if (prop) decls[prop] = value;
    });
    if (selector.startsWith('.')) map[selector.slice(1)] = decls;
  }
  return map;
}

/* ------------------------------------------------------------------ *
 * 2. 语义色映射
 * ------------------------------------------------------------------ */

/**
 * 原型 `.ic2` 的类 → 主题感知色。
 * 值是**组件 prop 名**（`{icR}` 等），不是字面量。
 */
const CLASS_SEMANTIC = {
  a1: { fill: 'icR' },
  a2: { fill: 'icG' },
  w: { fill: 'icW' },
  ring: { stroke: 'icW' },
  sw: { stroke: 'icW' },
  s: { stroke: 'color' },
  sa1: { stroke: 'icR' },
  sa2: { stroke: 'icG' },
};

/* ------------------------------------------------------------------ *
 * 3. attribute mapping
 * ------------------------------------------------------------------ */

const ATTR_MAP = {
  'stroke-width': 'strokeWidth',
  'stroke-linecap': 'strokeLinecap',
  'stroke-linejoin': 'strokeLinejoin',
  'stroke-dasharray': 'strokeDasharray',
  'stroke-dashoffset': 'strokeDashoffset',
  'fill-rule': 'fillRule',
  'clip-rule': 'clipRule',
  'clip-path': 'clipPath',
  'font-size': 'fontSize',
  'font-weight': 'fontWeight',
  'font-family': 'fontFamily',
  'text-anchor': 'textAnchor',
  'stop-color': 'stopColor',
  'stop-opacity': 'stopOpacity',
  'letter-spacing': 'letterSpacing',
  'dominant-baseline': 'alignmentBaseline',
};

/**
 * 不需要转换到 RN 的属性。
 * 注意：width/height 仅在根 <svg> 上需要忽略，
 * 图形元素（Rect/Circle 等）上的 width/height 必须保留。
 */
const SKIP_ATTRS = new Set([]);

const TAG_MAP = {
  path: 'Path',
  rect: 'Rect',
  circle: 'Circle',
  ellipse: 'Ellipse',
  line: 'Line',
  polyline: 'Polyline',
  polygon: 'Polygon',
  g: 'G',
  text: 'Text',
  tspan: 'TSpan',
  defs: 'Defs',
  linearGradient: 'LinearGradient',
  radialGradient: 'RadialGradient',
  stop: 'Stop',
  clipPath: 'ClipPath',
};

function mapAttrName(name) {
  if (ATTR_MAP[name]) return ATTR_MAP[name];
  if (name.includes('-')) return name.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
  return name;
}

/* ------------------------------------------------------------------ *
 * 4. transform parsing
 * ------------------------------------------------------------------ */

/**
 * SVG transform 串 -> RN transform 数组
 * rotate(a cx cy) => translate(cx,cy) rotate(a) translate(-cx,-cy)
 *
 * 注意：react-native-svg 的 transform 每个数组元素只能包含一种变换，
 * 因此 translateX / translateY 必须拆成独立的元素。
 */
function parseTransform(value) {
  if (!value) return null;
  const parts = [];
  const re = /([a-zA-Z]+)\s*\(([^)]*)\)/g;
  let m;
  while ((m = re.exec(value))) {
    const fn = m[1].toLowerCase();
    const args = m[2]
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    if (!args.length || args.some(Number.isNaN)) continue;

    switch (fn) {
      case 'rotate':
        if (args.length >= 3) {
          const [a, cx, cy] = args;
          parts.push({ translateX: cx });
          parts.push({ translateY: cy });
          parts.push({ rotate: `${a}deg` });
          parts.push({ translateX: -cx });
          parts.push({ translateY: -cy });
        } else {
          parts.push({ rotate: `${args[0]}deg` });
        }
        break;
      case 'translate':
        parts.push({ translateX: args[0] || 0 });
        if (args.length > 1) parts.push({ translateY: args[1] });
        break;
      case 'scale':
        parts.push({ scaleX: args[0] ?? 1 });
        if (args.length > 1) parts.push({ scaleY: args[1] });
        break;
      case 'skewx':
        parts.push({ skewX: args[0] });
        break;
      case 'skewy':
        parts.push({ skewY: args[0] });
        break;
      default:
        break;
    }
  }
  return parts.length ? parts : null;
}

/* ------------------------------------------------------------------ *
 * 5. attribute helpers
 * ------------------------------------------------------------------ */

/** 字面量 -> JSX 字符串字面量 */
function toJsAttrValue(v) {
  if (typeof v === 'number') return String(v);
  const s = String(v);
  if (/^-?\d+(\.\d+)?$/.test(s)) return s;
  if (s === 'none' || s === 'inherit') return `'${s}'`;
  return `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

/**
 * font-weight 在 SVG 中允许数字（100-900），
 * react-native-svg 接受 'normal' | 'bold' | '100'..'900' 字符串。
 *
 * ⚠️ 不能把 800 折叠成 'bold'（=700）—— 原型 `.ic2 text{font-weight:800}`
 * 与 'bold' 的字宽不同，必须保留原始数值。
 */
function normalizeFontWeight(value) {
  const s = String(value).trim();
  if (/^\d+$/.test(s)) {
    const n = Number(s);
    if (n === 400) return "'normal'";
    if (n === 700) return "'bold'";
    return `'${s}'`;
  }
  return `'${s}'`;
}

/** class 规则 + inline style */
function resolveStyle(node, cssClasses) {
  const style = {};
  const cls = node['@_class'];
  if (cls) {
    for (const c of String(cls).split(/\s+/).filter(Boolean)) {
      Object.assign(style, cssClasses[c] || {});
    }
  }
  const inline = node['@_style'];
  if (inline) {
    inline.split(';').forEach((decl) => {
      const idx = decl.indexOf(':');
      if (idx < 0) return;
      const prop = decl.slice(0, idx).trim();
      const value = decl.slice(idx + 1).trim();
      if (prop) style[prop] = value;
    });
  }
  return style;
}

/**
 * style + explicit attributes -> final props (explicit wins)
 *
 * 语义色处理：
 *   - class 命中 `CLASS_SEMANTIC` 的属性被替换为 `{icR}` / `{icG}` / `{icW}` / `{color}`
 *   - `fill="currentColor"` -> `fill={color}`
 */
function buildProps(node, cssClasses, skipSet = SKIP_ATTRS) {
  const style = resolveStyle(node, cssClasses);
  const props = {};
  const cls = node['@_class']
    ? String(node['@_class']).split(/\s+/).filter(Boolean)
    : [];

  for (const [k, v] of Object.entries(style)) {
    const name = mapAttrName(k);
    if (skipSet.has(name)) continue;
    if (name === 'fontWeight') {
      props[name] = normalizeFontWeight(v);
      continue;
    }
    props[name] = toJsAttrValue(v);
  }

  for (const [key, value] of Object.entries(node)) {
    if (!key.startsWith('@_')) continue;
    const raw = key.slice(2);
    if (skipSet.has(raw)) continue;
    /** `class` 是 CSS 选择器语义，RN 不支持 —— 语义色已在下方单独处理 */
    if (raw === 'class') continue;
    /**
     * `style` 内联样式已在 `resolveStyle()` 里解析并合入 props，
     * 不能原样输出（RN-SVG 不接受 `style="stroke-width:3"` 这种字符串）。
     */
    if (raw === 'style') continue;
    const name = mapAttrName(raw);
    if (name === 'transform') {
      const t = parseTransform(value);
      if (t) props.transform = t;
      continue;
    }
    if (name === 'fontWeight') {
      props[name] = normalizeFontWeight(value);
      continue;
    }
    // currentColor -> 主题语义色
    if (name === 'fill' && value === 'currentColor') {
      props.fill = '{color}';
      continue;
    }
    if (name === 'stroke' && value === 'currentColor') {
      props.stroke = '{color}';
      continue;
    }
    props[name] = toJsAttrValue(value);
  }

  // 语义色覆盖（放在最后 —— 原型的类语义优先级高于字面量）
  for (const c of cls) {
    const sem = CLASS_SEMANTIC[c];
    if (!sem) continue;
    for (const [prop, token] of Object.entries(sem)) {
      props[prop] = `{${token}}`;
    }
  }

  return props;
}

function renderProps(props) {
  const entries = Object.entries(props);
  if (!entries.length) return '';
  return entries
    .map(([k, v]) => {
      if (Array.isArray(v)) return `${k}={${JSON.stringify(v)}}`;
      if (typeof v === 'string' && v.startsWith('{') && v.endsWith('}')) {
        return `${k}={${v.slice(1, -1)}}`;
      }
      return `${k}={${v}}`;
    })
    .join(' ');
}

/* ------------------------------------------------------------------ *
 * 6. node conversion（preserveOrder —— 严格按文档顺序）
 * ------------------------------------------------------------------ */

/**
 * 一个「节点」= { tag, attrs, children, text }
 * @typedef {{ tag: string, attrs: Record<string,string>, children: SvgNode[], text: string }} SvgNode
 */

/**
 * 把 fast-xml-parser 的 `preserveOrder` 结果转成有序节点树。
 *
 * ⚠️ preserveOrder 下每个「条目」本身就是**一个节点**：
 *   `{ tag: [childEntry...], ':@': { '@_attr': 'value' } }`
 * 文本节点是 `{ '#text': 'IPO' }`。
 *
 * 早期实现把 `entry[tag]` 当作子节点数组再向下取一层，
 * 于是 `<rect/>` / `<path/>` / `<text/>` 等**全部被丢弃**（只剩空 Svg）。
 */
function toOrderedTree(entries) {
  const out = [];
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue;

    /** 文本节点：{ '#text': 'IPO' } —— fast-xml-parser 可能把纯数字文本解析成 number */
    if ('#text' in entry && Object.keys(entry).length === 1) {
      out.push({
        tag: '#text',
        attrs: {},
        children: [],
        text: String(entry['#text']),
      });
      continue;
    }

    const attrs = entry[':@'] ?? {};
    for (const key of Object.keys(entry)) {
      if (key === ':@' || key === '#text') continue;
      const childList = entry[key];
      if (!Array.isArray(childList)) continue;
      out.push({
        tag: key,
        attrs,
        children: toOrderedTree(childList),
        text: '',
      });
      break; // 一个条目只有一个标签键
    }
  }
  return out;
}

/** 从有序节点树收集文本内容 */
function collectText(node) {
  if (!node) return '';
  if (node.tag === '#text') return node.text ?? '';
  if (node.text) return node.text.trim();
  return node.children.map((c) => collectText(c)).join('');
}

function convertNode(node, cssClasses, ctx) {
  const tag = node.tag;
  if (tag === 'style') return '';
  if (!node || typeof node !== 'object') return '';

  /* defs */
  if (tag === 'defs') {
    const inner = convertChildren(node.children, cssClasses, ctx);
    return inner ? `<Defs>${inner}</Defs>` : '';
  }

  /* clipPath */
  if (tag === 'clipPath') {
    const id = node.attrs['@_id'];
    if (!id) return '';
    const inner = convertChildren(node.children, cssClasses, ctx);
    ctx.clipPaths[id] = `<ClipPath id="${id}">${inner}</ClipPath>`;
    return '';
  }

  /* gradients */
  if (tag === 'linearGradient' || tag === 'radialGradient') {
    const id = node.attrs['@_id'];
    if (!id) return '';
    const stops = [];
    node.children
      .filter((c) => c.tag === 'stop')
      .forEach((s, i) => {
        const style = resolveStyle(s.attrs, cssClasses);
        const offset = s.attrs['@_offset'] ?? style.offset ?? 0;
        const stopColor = s.attrs['@_stop-color'] ?? style['stop-color'] ?? '#000';
        const stopOpacity = s.attrs['@_stop-opacity'] ?? style['stop-opacity'];
        stops.push(
          `<Stop key="${id}-${i}" offset="${offset}" stopColor="${stopColor}"${
            stopOpacity ? ` stopOpacity="${stopOpacity}"` : ''
          } />`,
        );
      });
    const gp = [];
    for (const attr of ['x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'fx', 'fy']) {
      if (node.attrs[`@_${attr}`] !== undefined) gp.push(`${attr}="${node.attrs[`@_${attr}`]}"`);
    }
    const Comp = tag === 'linearGradient' ? 'LinearGradient' : 'RadialGradient';
    ctx.gradients[id] = `<${Comp} id="${id}" ${gp.join(' ')}>${stops.join('')}</${Comp}>`;
    return '';
  }

  const Comp = TAG_MAP[tag];
  if (!Comp) return '';

  const props = buildProps(node.attrs, cssClasses);

  /* text */
  if (Comp === 'Text') {
    const { fontFamily: _ff, ...rest } = props;
    const tspans = node.children.filter((c) => c.tag === 'tspan');
    const own = node.text ? node.text.trim() : '';
    if (tspans.length) {
      const inner = tspans
        .map(
          (t, i) =>
            `<TSpan key={${i}} ${renderProps(buildProps(t.attrs, cssClasses))}>${escapeJsx(
              collectText(t),
            )}</TSpan>`,
        )
        .join('');
      const lead = own ? `<TSpan key="own">${escapeJsx(own)}</TSpan>` : '';
      return `<Text ${renderProps(rest)}>${lead}${inner}</Text>`;
    }
    const content = collectText(node);
    if (!content) return '';
    return `<Text ${renderProps(rest)}>${escapeJsx(content)}</Text>`;
  }
  if (Comp === 'TSpan') {
    const content = collectText(node);
    return content ? `<TSpan ${renderProps(props)}>${escapeJsx(content)}</TSpan>` : '';
  }

  const children = convertChildren(node.children, cssClasses, ctx);
  const inner = children ? `>${children}</${Comp}>` : '/>';
  return `<${Comp} ${renderProps(props)}${inner}`;
}

function convertChildren(children, cssClasses, ctx) {
  let out = '';
  for (const child of children) {
    out += convertNode(child, cssClasses, ctx);
  }
  return out;
}

function escapeJsx(s) {
  return s.replace(/[{}]/g, '');
}

/* ------------------------------------------------------------------ *
 * 7. component name
 * ------------------------------------------------------------------ */

function toPascalCase(name) {
  return name
    .replace(/\.svg$/i, '')
    .replace(/[^\w\u4e00-\u9fa5]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join('');
}

/** 目录前缀映射：用于同名图标的消歧 */
const DIR_PREFIX = {
  Logo: 'Logo',
  功能图标: 'Func',
  国旗: 'Flag',
  底部导航: 'Tab',
  插画: 'Illu',
  通用图标: 'Common',
};

/* ------------------------------------------------------------------ *
 * 8. main
 * ------------------------------------------------------------------ */

function collectSvgs(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectSvgs(full));
    else if (entry.name.toLowerCase().endsWith('.svg')) out.push(full);
  }
  return out;
}

function main() {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    allowBooleanAttributes: true,
    parseAttributeValue: false,
    trimValues: true,
    textNodeName: '#text',
    /** 严格保留文档顺序 —— 这是 SVG 绘制顺序的正确前提 */
    preserveOrder: true,
  });

  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const svgFiles = collectSvgs(SRC_DIR);
  const index = [];
  const allImports = new Set();

  // 先统计文件名出现次数，用于同名消歧
  const baseNameCount = new Map();
  for (const file of svgFiles) {
    const n = toPascalCase(path.basename(file));
    baseNameCount.set(n, (baseNameCount.get(n) ?? 0) + 1);
  }

  for (const file of svgFiles) {
    const raw = fs.readFileSync(file, 'utf8');
    const rel = path.relative(ROOT, file).replace(/\\/g, '/');
    const relDir = path.dirname(rel);
    const dirName = path.basename(relDir);

    let css = '';
    const styleRe = /<style[^>]*>([\s\S]*?)<\/style>/g;
    let sm;
    while ((sm = styleRe.exec(raw))) css += sm[1];
    const cssClasses = parseCssClasses(css);
    const rawNoStyle = raw.replace(/<style[^>]*>[\s\S]*?<\/style>/g, '');

    let doc;
    try {
      doc = parser.parse(rawNoStyle);
    } catch (err) {
      console.error(`  x parse failed: ${rel} - ${err.message}`);
      continue;
    }

    // 找到根 <svg>
    // preserveOrder 结构：doc = [ { svg: [子节点...], ':@': {根属性} } ]
    let svgNode = null;
    for (const entry of doc) {
      if (!entry || typeof entry !== 'object') continue;
      if (Array.isArray(entry.svg)) {
        svgNode = {
          tag: 'svg',
          attrs: entry[':@'] ?? {},
          children: toOrderedTree(entry.svg),
          text: '',
        };
        break;
      }
    }

    if (!svgNode) {
      console.error(`  x no svg root: ${rel}`);
      continue;
    }

    const viewBox = svgNode.attrs['@_viewBox'] || '0 0 32 32';
    const ctx = { clipPaths: {}, gradients: {} };
    const body = convertChildren(svgNode.children, cssClasses, ctx);
    const defs = [...Object.values(ctx.gradients), ...Object.values(ctx.clipPaths)].join('');

    /** 是否为 `.ic2` 语义图标（需要主题感知色 props） */
    const isSemantic = /(^|\s)ic2(\s|$)/.test(String(svgNode.attrs['@_class'] ?? ''));

    /**
     * 默认色：
     *   - `.ic2` 语义图标 → 走主题注入（`color` 默认 icink，icR/icG/icW 有默认字面量）
     *   - 其他图标 → 根 `color` 属性 或 `stroke` 字面量
     */
    const defaultColor =
      cssClasses.ic2?.color ||
      svgNode.attrs['@_color'] ||
      (svgNode.attrs['@_stroke'] && svgNode.attrs['@_stroke'] !== 'currentColor'
        ? svgNode.attrs['@_stroke']
        : '#14171F');

    /**
     * 根 <svg> 上的 stroke / stroke-width 是所有子元素的默认值，
     * react-native-svg 会向下继承，因此需要显式搬到 <Svg> 根节点上，
     * 否则描边类图标（search/back/...）会完全不可见。
     *
     * 同时把描边色统一接到 `color` prop 上（currentColor 语义），
     * 这样图标可以跟随主题色变化。
     */
    const rootStroke = svgNode.attrs['@_stroke'];
    const rootStrokeWidth = svgNode.attrs['@_stroke-width'];
    const rootStrokeLinecap = svgNode.attrs['@_stroke-linecap'];
    const rootStrokeLinejoin = svgNode.attrs['@_stroke-linejoin'];
    const rootFill = svgNode.attrs['@_fill'];
    const svgProps = [
      rootFill ? `fill="${rootFill}"` : 'fill="none"',
      rootStroke ? 'stroke={color}' : '',
      rootStrokeWidth ? `strokeWidth="${rootStrokeWidth}"` : '',
      rootStrokeLinecap ? `strokeLinecap="${rootStrokeLinecap}"` : '',
      rootStrokeLinejoin ? `strokeLinejoin="${rootStrokeLinejoin}"` : '',
    ]
      .filter(Boolean)
      .join('\n      ');

    // 组件名：唯一时直接用文件名，重复时加目录前缀消歧
    const baseName = toPascalCase(path.basename(file));
    const compName =
      baseNameCount.get(baseName) > 1 ? `${DIR_PREFIX[dirName] ?? ''}${baseName}` : baseName;

    const used = new Set();
    for (const m of body.matchAll(/<([A-Z][A-Za-z]*)/g)) used.add(m[1]);
    for (const m of defs.matchAll(/<([A-Z][A-Za-z]*)/g)) used.add(m[1]);
    used.forEach((i) => allImports.add(i));

    const importList = [...used].sort().join(', ');
    const tsx = `/**
 * 自动生成，请勿手动修改。
 * 来源：${rel}
 */
import React from 'react';
import Svg, { ${importList} } from 'react-native-svg';
${
  isSemantic
    ? `import { useIconSemantics } from '../IconContext';
`
    : ''
}
export interface ${compName}Props {
  /** 图标尺寸（正方形图标使用） */
  size?: number;
  /** 宽度（非正方形图标使用，优先级高于 size） */
  width?: number;
  /** 高度（非正方形图标使用，优先级高于 size） */
  height?: number;
  /**
   * 图标主色（currentColor 语义）。
   * 对应原型 \`.ic2{color:var(--icink)}\` —— 暗夜主题应为 #E8EDF5。
   * 留空则自动取主题令牌（--icink）。
   */
  color?: string;
${
  isSemantic
    ? `  /** 语义红 —— 原型 var(--icr)：#F4511E / 鎏金 #E2502A（默认取主题值） */
  icR?: string;
  /** 语义绿 —— 原型 var(--icg)：#0B7A4B（默认取主题值） */
  icG?: string;
  /** 语义白 —— 原型 var(--icw)：#FFFFFF / 暗夜 #0F1729（默认取主题值） */
  icW?: string;
`
    : ''
}  style?: React.ComponentProps<typeof Svg>['style'];
}

export function ${compName}({
  size = 32,
  width,
  height,
  color${isSemantic ? ': colorProp' : ''} = ${isSemantic ? 'undefined' : `'${defaultColor}'`},
${isSemantic ? '  icR: icRProp,\n  icG: icGProp,\n  icW: icWProp,\n' : ''}  style,
}: ${compName}Props) {
  const w = width ?? size;
  const h = height ?? size;
${
  isSemantic
    ? `  /**
   * 语义色默认取主题令牌（--icr / --icg / --icw），
   * 保证暗夜 / 鎏金主题下图标配色与原型完全一致。
   */
  const sem = useIconSemantics();
  const icR = icRProp ?? sem.icR;
  const icG = icGProp ?? sem.icG;
  const icW = icWProp ?? sem.icW;
  /**
   * \`currentColor\`（--icink）默认取主题令牌 ——
   * 暗夜主题应为 #E8EDF5，若写死 #14171F 会变成「黑图标黑底」。
   */
  const color = colorProp ?? sem.icInk;
`
    : ''
}  return (
    <Svg
      width={w}
      height={h}
      viewBox="${viewBox}"
      ${svgProps}
      color={color}
      style={style}
    >
      ${defs}
      ${body}
    </Svg>
  );
}

export default ${compName};
`;

    fs.writeFileSync(path.join(OUT_DIR, `${compName}.tsx`), tsx, 'utf8');
    index.push({ name: compName, source: rel, viewBox });
  }

  const barrel = `/**
 * 自动生成，请勿手动修改。
 * 共 ${index.length} 个图标组件。
 */
${index.map((i) => `export { ${i.name}, type ${i.name}Props } from './${i.name}';`).join('\n')}

export { ICON_NAMES, type IconName } from './icon-names';
`;
  fs.writeFileSync(path.join(OUT_DIR, 'index.ts'), barrel, 'utf8');

  const names = `/**
 * 自动生成，请勿手动修改。
 */
export const ICON_NAMES = [
${index.map((i) => `  '${i.name}',`).join('\n')}
] as const;

export type IconName = (typeof ICON_NAMES)[number];
`;
  fs.writeFileSync(path.join(OUT_DIR, 'icon-names.ts'), names, 'utf8');

  console.log(`转换完成：${index.length} 个图标 -> ${path.relative(ROOT, OUT_DIR)}`);
  console.log(`使用到的 RN-SVG 组件：${[...allImports].sort().join(', ')}`);
}

main();
