// 为每个原型组件页导出：可见文本 + 标签结构 + class 清单
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const GROUPS = [
  '组件/启动',
  '组件/导航',
  '组件/市场',
  '组件/自选',
  '组件/开户',
  '组件/资讯',
  '组件/我的',
  '组件/弹层',
  '组件/资产',
  '组件/详情',
  '组件/功能页',
  '组件/反馈',
];

for (const g of GROUPS) {
  const dir = path.join(ROOT, g);
  if (!fs.existsSync(dir)) continue;
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.html')).sort();
  for (const f of files) {
    const html = fs.readFileSync(path.join(dir, f), 'utf8');
    const body = html.slice(html.indexOf('<body>'), html.lastIndexOf('</body>'));
    const noSvg = body.replace(/<svg[\s\S]*?<\/svg>/g, '<svg/>');
    const texts = [];
    const re = />([^<>]+)</g;
    let m;
    while ((m = re.exec(noSvg))) {
      const t = m[1].replace(/\s+/g, ' ').trim();
      if (t) texts.push(t);
    }
    const tags = [];
    const tre = /<([a-zA-Z][\w-]*)([^>]*?)(\/?)>/g;
    while ((m = tre.exec(noSvg))) {
      const cls = /class="([^"]*)"/.exec(m[2]);
      tags.push(`${m[1]}${cls ? '.' + cls[1].split(/\s+/).join('.') : ''}`);
    }
    const attrs = [];
    const are = /<(input|textarea|select|img|button)\b([^>]*?)>/g;
    while ((m = are.exec(noSvg))) {
      attrs.push(m[1] + ' ' + m[2].replace(/\s+/g, ' ').trim());
    }
    console.log(`\n\n========== ${g}/${f} ==========`);
    console.log('TEXT: ' + texts.join(' | '));
    console.log('TAGS: ' + tags.join(' '));
    if (attrs.length) console.log('CTRL: ' + attrs.join(' || '));
  }
}
