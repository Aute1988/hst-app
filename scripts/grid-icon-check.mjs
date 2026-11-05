/**
 * 对比：原型 index.html 市场页 `.grid` 的 `.gi` SVG ↔ RN `src/icons/generated/*.tsx`
 * 只比较路径/图形几何（忽略颜色类名），输出不一致的图标。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const start = html.indexOf('id="marketBody"');
const seg = html.slice(start, start + 30000);
const gStart = seg.indexOf('<div class="grid');
const open = seg.indexOf('>', gStart);
const re = /<(\/?)div\b/g;
re.lastIndex = open + 1;
let depth = 1;
let end = -1;
let m;
while ((m = re.exec(seg))) {
  depth += m[1] ? -1 : 1;
  if (depth === 0) { end = m.index; break; }
}
const inner = seg.slice(open + 1, end);

const giRe = /<div class="gi"[^>]*>([\s\S]*?)<span>([^<]*)<\/span>\s*<\/div>/g;
const items = [];
let gi;
while ((gi = giRe.exec(inner))) {
  const svg = (gi[1].match(/<svg[\s\S]*?<\/svg>/) || [''])[0];
  items.push({ label: gi[2], svg });
}

/** 抽取几何签名：所有 d / rect / circle / text 关键属性 */
function signature(svg) {
  const parts = [];
  const elRe = /<(path|rect|circle|ellipse|line|polyline|polygon|text)\b([^>]*)\/?>/g;
  let e;
  while ((e = elRe.exec(svg))) {
    const tag = e[1];
    const attrs = e[2];
    const pick = (n) => (attrs.match(new RegExp(`${n}="([^"]*)"`)) || [])[1];
    if (tag === 'path') parts.push(`path:${pick('d')}`);
    else if (tag === 'rect')
      parts.push(`rect:${pick('x')},${pick('y')},${pick('width')},${pick('height')},${pick('rx')}`);
    else if (tag === 'circle') parts.push(`circle:${pick('cx')},${pick('cy')},${pick('r')}`);
    else if (tag === 'text')
      parts.push(`text:${pick('x')},${pick('y')},${pick('font-size')},${(svg.match(/<text[^>]*>([^<]*)</) || [])[1]}`);
    else parts.push(`${tag}:${attrs.trim()}`);
  }
  return parts.join('|');
}

/** RN JSX 属性提取：cx={26.5} / cx="26.5" / cx={'26.5'} */
function rnProp(attrs, name) {
  const re = new RegExp(`\\b${name}=(?:\\{([^}]*)\\}|"([^"]*)")`);
  const m = attrs.match(re);
  if (!m) return undefined;
  let v = (m[1] ?? m[2] ?? '').trim();
  // 去掉 JSX 表达式外壳，如 '26.5'
  v = v.replace(/^['"]|['"]$/g, '');
  return v;
}

function rnSignature(file) {
  const src = fs.readFileSync(path.join(ROOT, 'src/icons/generated', file), 'utf8');
  const body = src.slice(src.indexOf('>') + 1, src.lastIndexOf('</Svg>'));
  const parts = [];
  const elRe = /<(Path|Rect|Circle|Ellipse|Line|Polyline|Polygon|Text)\b([^>]*?)\/?>/g;
  let e;
  while ((e = elRe.exec(body))) {
    const tag = e[1];
    const attrs = e[2];
    if (tag === 'Path') parts.push(`path:${rnProp(attrs, 'd')}`);
    else if (tag === 'Rect')
      parts.push(
        `rect:${rnProp(attrs, 'x')},${rnProp(attrs, 'y')},${rnProp(attrs, 'width')},${rnProp(
          attrs,
          'height',
        )},${rnProp(attrs, 'rx')}`,
      );
    else if (tag === 'Circle')
      parts.push(`circle:${rnProp(attrs, 'cx')},${rnProp(attrs, 'cy')},${rnProp(attrs, 'r')}`);
    else if (tag === 'Text')
      parts.push(
        `text:${rnProp(attrs, 'x')},${rnProp(attrs, 'y')},${rnProp(attrs, 'fontSize')},${(
          body.match(/<Text[^>]*>([^<]*)<\/Text>/) || []
        )[1]}`,
      );
    else parts.push(`${tag}:${attrs.trim()}`);
  }
  return parts.join('|');
}

const RN_FILE = {
  新股IPO: '新股IPO.tsx',
  我的新股: '我的新股.tsx',
  战略配售: '战略配售.tsx',
  大宗交易: '大宗交易.tsx',
  融资融券: '融资融券.tsx',
  资金流向: '资金流向.tsx',
  资金转换: '资金转换.tsx',
  在线客服: '在线客服.tsx',
};

let bad = 0;
for (const { label, svg } of items) {
  const f = RN_FILE[label];
  if (!f) {
    console.log(`?? ${label}: 无对应 RN 图标文件`);
    continue;
  }
  const p = signature(svg);
  const r = rnSignature(f);
  if (p === r) {
    console.log(`OK  ${label}`);
  } else {
    bad++;
    console.log(`XX  ${label}  (${f})`);
    console.log(`    原型: ${p}`);
    console.log(`    RN  : ${r}`);
  }
}
console.log(bad === 0 ? '\n✓ 8 个宫格图标几何全部一致' : `\n✗ ${bad} 个不一致`);
