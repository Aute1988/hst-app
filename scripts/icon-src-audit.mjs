/**
 * 图标审计 —— 对比原型 `index.html` 的 `GI` 注册表 与 `图标/` 下的 SVG 文件。
 *
 * 只读原型，不改。输出：
 *   1. 原型有、我们没有（或反之）的功能图标
 *   2. 图形几何（子元素序列 + 关键属性）不一致的图标
 *
 * 用法: node scripts/icon-src-audit.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

/* ---------------- 原型 GI 注册表 ---------------- */
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

const gi = {};
{
  const m = html.match(/Object\.assign\(GI,\{[\s\S]*?\}\);/);
  if (m) {
    let block = m[0].replace(/\\"/g, '"').replace(/\\'/g, "'");
    const re = /"([\u4e00-\u9fa5A-Za-z0-9_]+)"\s*:\s*"([\s\S]*?)"(?=,"[\u4e00-\u9fa5A-Za-z0-9_]+"\s*:|})/g;
    let mm;
    while ((mm = re.exec(block))) gi[mm[1]] = mm[2];
  }
  // 别名（先处理，避免被下面的单条赋值覆盖）
  const re3 = /GI\.([\u4e00-\u9fa5A-Za-z0-9_]+)\s*=\s*GI\.([\u4e00-\u9fa5A-Za-z0-9_]+)\s*;/g;
  let m3;
  while ((m3 = re3.exec(html))) gi[m3[1]] = `ALIAS:${m3[2]}`;
  // 单条赋值（覆盖 Object.assign）
  const re2 = /GI\.([\u4e00-\u9fa5A-Za-z0-9_]+)\s*=\s*(?:'([^']*)'|"([^"]*)")/g;
  let m2;
  while ((m2 = re2.exec(html))) gi[m2[1]] = m2[2] || m2[3];
  // 别名目标解析
  for (const k of Object.keys(gi)) {
    if (gi[k].startsWith('ALIAS:')) {
      const t = gi[k].slice('ALIAS:'.length);
      gi[k] = gi[t] ?? `ALIAS:${t}`;
    }
  }
}

/* ---------------- 我们本地图标 ---------------- */
const FUNC_DIR = path.join(ROOT, '图标', '功能图标');
const local = {};
for (const f of fs.readdirSync(FUNC_DIR)) {
  if (!f.toLowerCase().endsWith('.svg')) continue;
  const raw = fs.readFileSync(path.join(FUNC_DIR, f), 'utf8');
  local[path.basename(f, '.svg')] = raw
    .replace(/<style[\s\S]*?<\/style>/g, '')
    .replace(/^[\s\S]*?<svg[^>]*>/, '')
    .replace(/<\/svg>\s*$/, '')
    .trim();
}

/* ---------------- 归一化：提取子元素序列 ---------------- */
function normalizeSvg(inner) {
  const out = [];
  const re = /<(path|rect|circle|ellipse|line|polyline|polygon|text|g|tspan)\b([^>]*?)\/?>/g;
  let m;
  while ((m = re.exec(inner))) {
    const tag = m[1];
    const attrs = m[2] || '';
    const get = (k) => {
      const r = new RegExp(`${k}="([^"]*)"`);
      const mm = attrs.match(r);
      return mm ? mm[1] : null;
    };
    const cls = get('class');
    out.push({
      tag,
      d: get('d'),
      x: get('x'),
      y: get('y'),
      w: get('width'),
      h: get('height'),
      r: get('r'),
      cx: get('cx'),
      cy: get('cy'),
      rx: get('rx'),
      fill: get('fill'),
      stroke: get('stroke'),
      cls,
    });
  }
  return out;
}

function geoKey(list) {
  return list
    .map((e) => {
      const parts = [e.tag];
      if (e.d) parts.push('d=' + e.d);
      if (e.x) parts.push('x=' + e.x);
      if (e.y) parts.push('y=' + e.y);
      if (e.w) parts.push('w=' + e.w);
      if (e.h) parts.push('h=' + e.h);
      if (e.r) parts.push('r=' + e.r);
      if (e.cx) parts.push('cx=' + e.cx);
      if (e.cy) parts.push('cy=' + e.cy);
      if (e.rx) parts.push('rx=' + e.rx);
      if (e.fill) parts.push('f=' + e.fill);
      if (e.cls) parts.push('c=' + e.cls);
      return parts.join('|');
    })
    .join(' ; ');
}

const protoNames = Object.keys(gi).filter((k) => !gi[k].startsWith('ALIAS:'));
const aliasNames = Object.keys(gi).filter((k) => gi[k].startsWith('ALIAS:'));

console.log('=== 原型 GI 图标数: ' + protoNames.length + ' (含别名 ' + aliasNames.length + ') ===');
console.log('=== 本地图标文件数: ' + Object.keys(local).length + ' ===\n');

const report = [];

for (const name of protoNames) {
  const inner = gi[name].replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').trim();
  const p = geoKey(normalizeSvg(inner));
  const l = local[name] ? geoKey(normalizeSvg(local[name])) : null;
  if (l === null) {
    report.push(['MISSING', name, '本地缺少 ' + name + '.svg']);
  } else if (l !== p) {
    report.push(['DIFF', name, '几何不一致']);
  }
}

// 别名：检查本地别名目标是否存在且内容一致
for (const alias of aliasNames) {
  const target = gi[alias].slice('ALIAS:'.length);
  if (!local[alias]) {
    report.push(['MISSING', alias, '本地缺少 ' + alias + '.svg']);
    continue;
  }
  const inner = gi[target] ? gi[target].replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').trim() : '';
  const p = geoKey(normalizeSvg(inner));
  const l = geoKey(normalizeSvg(local[alias]));
  if (p && l !== p) report.push(['DIFF', alias, '别名目标 ' + target + ' 与本地 ' + alias + ' 不一致']);
}

// 本地多余
for (const name of Object.keys(local)) {
  if (!gi[name]) report.push(['EXTRA', name, '原型 GI 中无此图标']);
}

let bad = 0;
for (const [kind, name, msg] of report) {
  console.log(`[${kind}] ${name} —— ${msg}`);
  bad += 1;
}
console.log(`\n共 ${bad} 项待处理`);

if (process.argv.includes('--detail')) {
  for (const [kind, name] of report) {
    if (kind !== 'DIFF') continue;
    console.log('\n===== ' + name + ' =====');
    console.log('--- 原型 ---');
    console.log(
      normalizeSvg(gi[name].replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, ''))
        .map((e) => JSON.stringify(e))
        .join('\n'),
    );
    console.log('--- 本地 ---');
    console.log(
      normalizeSvg(local[name])
        .map((e) => JSON.stringify(e))
        .join('\n'),
    );
  }
}
