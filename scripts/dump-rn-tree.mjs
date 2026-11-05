import fs from 'node:fs';
import path from 'node:path';

const OUT = '.tmp-spec/rn-tree';
fs.mkdirSync(OUT, { recursive: true });

const walk = (d) =>
  fs.readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)],
  );

const files = walk('src').filter((f) => /\.tsx$/.test(f));

/** 极简 JSX 树提取：输出 缩进 + 标签 + 关键 props */
function tree(src) {
  const lines = src.split('\n');
  const out = [];
  let depth = 0;
  const stack = [];
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('//') || line.startsWith('*') || line.startsWith('/*')) continue;
    // 关闭标签
    const close = line.match(/^<\/?([A-Za-z][\w.]*)/);
    if (close) {
      const tag = close[1];
      const selfClose = /\/>$/.test(line) || line.endsWith('/>');
      if (line.startsWith('</')) {
        depth = Math.max(0, depth - 1);
        stack.pop();
        continue;
      }
      const props = line
        .replace(/^<[A-Za-z][\w.]*/, '')
        .replace(/\/?>$/, '')
        .replace(/\s*\/$/, '')
        .trim();
      const styleProp = props.match(/style=\{?\[?([^}\]]*)/);
      const key = props.match(/key=\{?["']([^"']+)/);
      out.push(
        '  '.repeat(depth) +
          tag +
          (key ? ` key=${key[1]}` : '') +
          (styleProp ? ` style~${styleProp[1].trim().slice(0, 60)}` : ''),
      );
      if (!selfClose) {
        depth++;
        stack.push(tag);
      }
      continue;
    }
    // 文本节点
    const txt = line.replace(/^\{?\s*/, '').replace(/\}?$/, '');
    if (
      txt &&
      !txt.startsWith('import ') &&
      !txt.startsWith('export ') &&
      !txt.startsWith('const ') &&
      !txt.startsWith('function ') &&
      !txt.startsWith('type ') &&
      !txt.startsWith('return') &&
      !txt.startsWith('}')
    ) {
      out.push('  '.repeat(depth) + '· ' + txt.slice(0, 120));
    }
  }
  return out.join('\n');
}

for (const f of files) {
  const name = f.replace(/[\\/]/g, '__');
  fs.writeFileSync(path.join(OUT, name + '.txt'), tree(fs.readFileSync(f, 'utf8')), 'utf8');
}
console.log('ok', files.length);
