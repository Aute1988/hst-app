import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** 读取原型 HTML 的 <body> 内容（去掉 script/style） */
export function protoBody(rel) {
  const s = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  let b = s.slice(s.indexOf('<body'));
  b = b.replace(/<script[\s\S]*?<\/script>/g, '');
  b = b.replace(/<style[\s\S]*?<\/style>/g, '');
  return b;
}

/** 提取原型里所有 class 名 */
export function protoClasses(rel) {
  const b = protoBody(rel);
  const set = new Set();
  for (const m of b.matchAll(/class="([^"]+)"/g)) m[1].split(/\s+/).forEach((c) => c && set.add(c));
  return [...set];
}

/** 提取原型里所有可见文本 */
export function protoTexts(rel) {
  const b = protoBody(rel);
  const out = [];
  for (const m of b.matchAll(/>([^<>]+)</g)) {
    const t = m[1].replace(/\s+/g, ' ').trim();
    if (t) out.push(t);
  }
  return out;
}

/** 读取 CSS 规则 */
export function cssRules(file = '样式/components.css') {
  const css = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const rules = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(css))) {
    const sel = m[1].trim().replace(/\s+/g, ' ');
    const body = m[2].trim();
    if (!sel || sel.startsWith('@') || !body) continue;
    rules.push({ sel, body });
  }
  return rules;
}

/** 查某 class 的所有 CSS 规则 */
export function cssFor(cls, file = '样式/components.css') {
  return cssRules(file).filter((r) =>
    r.sel.split(',').some((s) => {
      const t = s.trim();
      return t.includes(`.${cls}`);
    })
  );
}
