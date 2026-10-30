#!/usr/bin/env node
/**
 * SVG -> React Native (react-native-svg) component converter.
 *
 * Input : 62 SVG files under `图标/`
 * Output: `src/icons/generated/*.tsx` - one named export component per SVG
 *
 * Handles SVG features found in the existing icon set:
 *   - inline `<style>` CSS classes (.a1/.a2/.w/.ring/.s/.sw/.sa1/.sa2/.ic2)
 *   - `currentColor` inheritance (mapped to the RN-SVG root `color` prop)
 *   - transform: rotate(a cx cy) / rotate(a) / translate(x y) / scale(s)
 *   - clipPath / radialGradient / linearGradient + stop
 *   - `<text>` / `<tspan>`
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
 * 2. attribute mapping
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
const SKIP_ATTRS = new Set([
  'class',
  'style',
  'xmlns',
  'version',
  'encoding',
  'id',
  'offset',
  'xlink:href',
  'color',
  'transform-origin',
]);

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
 * 3. transform parsing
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
        if (args.length > 1) parts.push({ translateY: args[1] || 0 });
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
 * 4. attribute helpers
 * ------------------------------------------------------------------ */

function toJsAttrValue(v) {
  if (typeof v === 'number') return String(v);
  const s = String(v);
  if (/^-?\d+(\.\d+)?$/.test(s)) return s;
  if (s === 'none' || s === 'inherit') return `'${s}'`;
  return `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

/**
 * font-weight 在 SVG 中允许数字（100-900），
 * 但 react-native-svg 只接受 'normal' | 'bold' | '100'..'900' 字符串。
 */
function normalizeFontWeight(value) {
  const s = String(value).trim();
  if (/^\d+$/.test(s)) {
    const n = Number(s);
    if (n >= 700) return "'bold'";
    if (n === 400 || n === 500) return "'normal'";
    return `'${s}'`;
  }
  return `'${s}'`;
}

/** class rules + inline style */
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

/** style + explicit attributes -> final props (explicit wins) */
function buildProps(node, cssClasses, skipSet = SKIP_ATTRS) {
  const style = resolveStyle(node, cssClasses);
  const props = {};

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
    props[name] = toJsAttrValue(value);
  }

  return props;
}

function renderProps(props) {
  const entries = Object.entries(props);
  if (!entries.length) return '';
  return entries
    .map(([k, v]) => {
      if (Array.isArray(v)) return `${k}={${JSON.stringify(v)}}`;
      return `${k}={${v}}`;
    })
    .join(' ');
}

function extractText(node) {
  if (node['#text']) return String(node['#text']).trim();
  const tspans = Array.isArray(node.tspan) ? node.tspan : node.tspan ? [node.tspan] : [];
  if (tspans.length) return tspans.map((t) => extractText(t)).join('');
  return '';
}

/* ------------------------------------------------------------------ *
 * 5. node conversion
 * ------------------------------------------------------------------ */

function childTags(node) {
  return Object.keys(node).filter((k) => !k.startsWith('@_') && !k.startsWith('#') && k !== 'style');
}

function convertNode(tag, node, cssClasses, ctx) {
  if (tag === 'style') return '';
  if (!node || typeof node !== 'object') return '';

  /* defs */
  if (tag === 'defs') {
    const inner = convertChildren(node, cssClasses, ctx);
    return inner ? `<Defs>${inner}</Defs>` : '';
  }

  /* clipPath */
  if (tag === 'clipPath') {
    const id = node['@_id'];
    if (!id) return '';
    const inner = convertChildren(node, cssClasses, ctx);
    ctx.clipPaths[id] = `<ClipPath id="${id}">${inner}</ClipPath>`;
    return '';
  }

  /* gradients */
  if (tag === 'linearGradient' || tag === 'radialGradient') {
    const id = node['@_id'];
    if (!id) return '';
    const stops = [];
    const stopNodes = Array.isArray(node.stop) ? node.stop : node.stop ? [node.stop] : [];
    stopNodes.forEach((s, i) => {
      const style = resolveStyle(s, cssClasses);
      const offset = s['@_offset'] ?? style.offset ?? 0;
      const stopColor = s['@_stop-color'] ?? style['stop-color'] ?? '#000';
      const stopOpacity = s['@_stop-opacity'] ?? style['stop-opacity'];
      stops.push(
        `<Stop key="${id}-${i}" offset="${offset}" stopColor="${stopColor}"${
          stopOpacity ? ` stopOpacity="${stopOpacity}"` : ''
        } />`,
      );
    });
    const gp = [];
    for (const attr of ['x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'fx', 'fy']) {
      if (node[`@_${attr}`] !== undefined) gp.push(`${attr}="${node[`@_${attr}`]}"`);
    }
    const Comp = tag === 'linearGradient' ? 'LinearGradient' : 'RadialGradient';
    ctx.gradients[id] = `<${Comp} id="${id}" ${gp.join(' ')}>${stops.join('')}</${Comp}>`;
    return '';
  }

  const Comp = TAG_MAP[tag];
  if (!Comp) return '';

  const props = buildProps(node, cssClasses);
  const children = convertChildren(node, cssClasses, ctx);

  /* text */
  if (Comp === 'Text') {
    const tspans = Array.isArray(node.tspan) ? node.tspan : node.tspan ? [node.tspan] : [];
    const { fontFamily: _ff, ...rest } = props;
    if (tspans.length) {
      const inner = tspans
        .map(
          (t, i) =>
            `<TSpan key={${i}} ${renderProps(buildProps(t, cssClasses))}>${escapeJsx(extractText(t))}</TSpan>`,
        )
        .join('');
      return `<Text ${renderProps(rest)}>${inner}</Text>`;
    }
    const content = extractText(node);
    if (!content) return '';
    return `<Text ${renderProps(rest)}>${escapeJsx(content)}</Text>`;
  }
  if (Comp === 'TSpan') {
    const content = extractText(node);
    return content ? `<TSpan ${renderProps(props)}>${escapeJsx(content)}</TSpan>` : '';
  }

  const inner = children ? `>${children}</${Comp}>` : '/>';
  return `<${Comp} ${renderProps(props)}${inner}`;
}

function convertChildren(node, cssClasses, ctx) {
  let out = '';
  for (const tag of childTags(node)) {
    const value = node[tag];
    if (Array.isArray(value)) {
      for (const item of value) out += convertNode(tag, item, cssClasses, ctx);
    } else {
      out += convertNode(tag, value, cssClasses, ctx);
    }
  }
  return out;
}

function escapeJsx(s) {
  return s.replace(/[{}]/g, '');
}

/* ------------------------------------------------------------------ *
 * 6. component name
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
 * 7. main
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

    const svgNode = doc.svg;
    if (!svgNode || typeof svgNode !== 'object') {
      console.error(`  x no svg root: ${rel}`);
      continue;
    }

    const viewBox = svgNode['@_viewBox'] || '0 0 32 32';
    const ctx = { clipPaths: {}, gradients: {} };
    const body = convertChildren(svgNode, cssClasses, ctx);
    const defs = [...Object.values(ctx.gradients), ...Object.values(ctx.clipPaths)].join('');
    const defaultColor = cssClasses.ic2?.color || svgNode['@_color'] || '#14171F';

    // 组件名：唯一时直接用文件名，重复时加目录前缀消歧
    const baseName = toPascalCase(path.basename(file));
    const compName = baseNameCount.get(baseName) > 1
      ? `${DIR_PREFIX[dirName] ?? ''}${baseName}`
      : baseName;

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

export interface ${compName}Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function ${compName}({ size = 32, color = '${defaultColor}', style }: ${compName}Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="${viewBox}"
      fill="none"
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
