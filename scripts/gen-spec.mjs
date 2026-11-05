// 生成紧凑版规格（TEXT + STRUCTURE），用于逐页核对
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const cssJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/css-rules.json'), 'utf8'));
const byClass = cssJson.byClass;

const GROUPS = [
  '组件/启动', '组件/导航', '组件/市场', '组件/自选', '组件/开户',
  '组件/资讯', '组件/我的', '组件/弹层', '组件/资产', '组件/详情',
  '组件/功能页', '组件/反馈',
];

const outDir = path.join(ROOT, '.tmp-spec');
fs.mkdirSync(outDir, { recursive: true });

const KEY_PROPS = [
  'display','position','width','height','max-width','max-height','min-height',
  'padding','margin','gap','flex','flex-direction','justify-content','align-items',
  'font-size','font-weight','line-height','color','background','background-color',
  'border','border-radius','box-shadow','overflow','opacity','z-index','text-align',
  'letter-spacing','white-space','transform','transition','animation','object-fit',
  'scrollbar-width','scrollbar-color','gap','row-gap','column-gap','min-width','flex-wrap',
];

let idx = 0;
const index = [];
for (const g of GROUPS) {
  const dir = path.join(ROOT, g);
  if (!fs.existsSync(dir)) continue;
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.html')).sort();
  for (const f of files) {
    const html = fs.readFileSync(path.join(dir, f), 'utf8');
    const body = html.slice(html.indexOf('<body>'), html.lastIndexOf('</body>'));
    const noSvg = body.replace(/<svg[\s\S]*?<\/svg>/g, '[svg]');
    const texts = [];
    const re = />([^<>]+)</g;
    let m;
    while ((m = re.exec(noSvg))) {
      const t = m[1].replace(/\s+/g, ' ').trim();
      if (t) texts.push(t);
    }
    const lines = [];
    const stack = [];
    const tre = /<(\/?)([a-zA-Z][\w-]*)([^>]*?)(\/?)>/g;
    while ((m = tre.exec(noSvg))) {
      const [, close, tag, attrs, selfClose] = m;
      if (close) { stack.pop(); continue; }
      const cls = /class="([^"]*)"/.exec(attrs);
      const id = /id="([^"]*)"/.exec(attrs);
      const st = /style="([^"]*)"/.exec(attrs);
      const line = `${'  '.repeat(stack.length)}${tag}${id ? `#${id[1]}` : ''}${cls ? `.${cls[1].split(/\s+/).join('.')}` : ''}${st ? ` {${st[1]}}` : ''}`;
      lines.push(line);
      if (!selfClose && !/^(img|input|br|hr|meta|link|source|svg)$/i.test(tag)) stack.push(tag);
    }
    const classSet = new Set();
    for (const mm of body.matchAll(/class="([^"]+)"/g)) mm[1].split(/\s+/).forEach((c) => c && classSet.add(c));
    const cssLines = [];
    for (const c of [...classSet].sort()) {
      const entries = byClass[c];
      if (!entries) continue;
      for (const e of entries) {
        const keep = Object.entries(e.decls)
          .filter(([k]) => KEY_PROPS.includes(k))
          .map(([k, v]) => `${k}:${v}`)
          .join('; ');
        if (keep) cssLines.push(`${e.selector} { ${keep} }`);
      }
    }
    const name = String(idx).padStart(2, '0');
    const label = `${g}/${f}`;
    fs.writeFileSync(
      path.join(outDir, `${name}.md`),
      `=== ${label} ===\n--TEXT--\n${texts.join(' | ')}\n--STRUCT--\n${lines.join('\n')}\n--CSS--\n${cssLines.join('\n')}\n`,
      'utf8',
    );
    index.push(`${name}\t${label}`);
    idx++;
  }
}
fs.writeFileSync(path.join(outDir, '_index.txt'), index.join('\n'), 'utf8');
console.log('pages:', idx);
