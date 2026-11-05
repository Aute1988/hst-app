import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');

/** 从 index.html 提取运行期 GI 图标表（Object.assign(GI,{...}) 与 GI.x=... 覆盖） */
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

const out = {};

/** 1) Object.assign(GI, { "名称": "<svg .../>", ... }) */
const assignRe = /Object\.assign\(GI,\s*\{([\s\S]*?)\}\)\s*;/g;
let m;
while ((m = assignRe.exec(html))) {
  // 手工解析 "key":"value" 对
  const body = m[1];
  const pairRe = /"([^"]+)"\s*:\s*"((?:[^"\\]|\\.)*)"/g;
  let p;
  while ((p = pairRe.exec(body))) {
    out[p[1]] = p[2].replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  }
}

/** 2) GI.x = GI.y  别名 */
const aliasRe = /GI\.([A-Za-z一-龥]+)\s*=\s*GI\.([A-Za-z一-龥]+)\s*;/g;
while ((m = aliasRe.exec(html))) {
  if (out[m[1]] === undefined && out[m[2]] !== undefined) out[m[1]] = out[m[2]];
  else if (out[m[1]] !== undefined && out[m[2]] !== undefined) out[m[1]] = out[m[2]];
}

/** 3) GI.x = '<svg ...>' 直接赋值（单个） */
const directRe = /GI\.([A-Za-z一-龥]+)\s*=\s*'((?:[^'\\]|\\.)*)'\s*;/g;
while ((m = directRe.exec(html))) {
  out[m[1]] = m[2].replace(/\\"/g, '"').replace(/\\\\/g, '\\');
}

console.log(JSON.stringify(out, null, 2));
