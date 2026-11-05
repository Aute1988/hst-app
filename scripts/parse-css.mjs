// 解析 components.css，导出每条规则（选择器 + 声明），用于 RN 实现的 1:1 对照
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const css = fs.readFileSync(path.join(ROOT, '样式/components.css'), 'utf8');

// 去掉注释
const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');

const rules = [];
// 匹配 `选择器 { 声明 }`
const re = /([^{}]+)\{([^{}]*)\}/g;
let m;
while ((m = re.exec(clean))) {
  const selector = m[1].trim().replace(/\s+/g, ' ');
  const body = m[2].trim();
  if (!selector || selector.startsWith('@') && !selector.includes('{')) {
    // @media / @keyframes 单独处理
    if (selector.startsWith('@media')) continue;
    if (selector.startsWith('@keyframes')) {
      rules.push({ type: 'keyframes', selector, body });
      continue;
    }
  }
  const decls = {};
  body.split(';').forEach((d) => {
    const i = d.indexOf(':');
    if (i < 0) return;
    decls[d.slice(0, i).trim()] = d.slice(i + 1).trim();
  });
  rules.push({ type: 'rule', selector, decls, line: clean.slice(0, m.index).split('\n').length });
}

const byClass = {};
for (const r of rules) {
  if (r.type !== 'rule') continue;
  // 提取 class 名
  const cls = [...r.selector.matchAll(/\.([A-Za-z0-9_-]+)/g)].map((x) => x[1]);
  if (!cls.length) continue;
  for (const c of new Set(cls)) {
    (byClass[c] ??= []).push({ selector: r.selector, decls: r.decls, line: r.line });
  }
}

fs.writeFileSync(
  path.join(ROOT, 'scripts/css-rules.json'),
  JSON.stringify({ rules, byClass }, null, 1),
);
console.log(`解析 ${rules.length} 条规则，${Object.keys(byClass).length} 个 class`);
