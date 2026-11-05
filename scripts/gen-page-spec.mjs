// 从 index.html 提取 5 个一级页 section，生成结构规格
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const cssJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/css-rules.json'), 'utf8'));
const byClass = cssJson.byClass;

const KEY_PROPS = [
  'display','position','width','height','max-width','max-height','min-height',
  'padding','margin','gap','flex','flex-direction','justify-content','align-items',
  'font-size','font-weight','line-height','color','background','background-color',
  'border','border-radius','box-shadow','overflow','opacity','z-index','text-align',
  'letter-spacing','white-space','transform','transition','animation','object-fit',
  'scrollbar-width','scrollbar-color','row-gap','column-gap','min-width','flex-wrap',
];

const outDir = path.join(ROOT, '.tmp-spec');
fs.mkdirSync(outDir, { recursive: true });

const ids = ['p-watch', 'p-market', 'p-open', 'p-news', 'p-me'];
for (const id of ids) {
  const start = html.indexOf(`id="${id}"`);
  if (start < 0) continue;
  const open = html.lastIndexOf('<section', start);
  // 找到配对的 </section>
  let depth = 0;
  const re = /<(\/?)section/g;
  re.lastIndex = open;
  let m, end = -1;
  while ((m = re.exec(html))) {
    if (m[1] === '/') { depth--; if (depth === 0) { end = m.index; break; } }
    else depth++;
  }
  const seg = html.slice(open, end + 10);
  const noSvg = seg.replace(/<svg[\s\S]*?<\/svg>/g, '[svg]');
  const texts = [];
  const tre = />([^<>]+)</g;
  let mm;
  while ((mm = tre.exec(noSvg))) {
    const t = mm[1].replace(/\s+/g, ' ').trim();
    if (t) texts.push(t);
  }
  const lines = [];
  const stack = [];
  const tre2 = /<(\/?)([a-zA-Z][\w-]*)([^>]*?)(\/?)>/g;
  while ((mm = tre2.exec(noSvg))) {
    const [, close, tag, attrs, selfClose] = mm;
    if (close) { stack.pop(); continue; }
    const cls = /class="([^"]*)"/.exec(attrs);
    const sid = /id="([^"]*)"/.exec(attrs);
    const stl = /style="([^"]*)"/.exec(attrs);
    lines.push(`${'  '.repeat(stack.length)}${tag}${sid ? `#${sid[1]}` : ''}${cls ? `.${cls[1].split(/\s+/).join('.')}` : ''}${stl ? ` {${stl[1]}}` : ''}`);
    if (!selfClose && !/^(img|input|br|hr|meta|link|source|svg)$/i.test(tag)) stack.push(tag);
  }
  const classSet = new Set();
  for (const x of seg.matchAll(/class="([^"]+)"/g)) x[1].split(/\s+/).forEach((c) => c && classSet.add(c));
  const cssLines = [];
  for (const c of [...classSet].sort()) {
    const entries = byClass[c];
    if (!entries) continue;
    for (const e of entries) {
      const keep = Object.entries(e.decls).filter(([k]) => KEY_PROPS.includes(k)).map(([k, v]) => `${k}:${v}`).join('; ');
      if (keep) cssLines.push(`${e.selector} { ${keep} }`);
    }
  }
  fs.writeFileSync(path.join(outDir, `PAGE_${id}.md`),
    `=== index.html#${id} ===\n--TEXT--\n${texts.join(' | ')}\n--STRUCT--\n${lines.join('\n')}\n--CSS--\n${cssLines.join('\n')}\n`, 'utf8');
}
console.log('ok');
