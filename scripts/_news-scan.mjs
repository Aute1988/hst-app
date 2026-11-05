import fs from 'node:fs';
const s = fs.readFileSync('20261102.html', 'utf8');

// 是否引用外部样式表
console.log('links:', (s.match(/<link[^>]*>/g) || []).join('\n'));

// 提取所有 <style> 块
const styles = [...s.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]);
console.log('style blocks:', styles.length, styles.map((x) => x.length).join(','));

// 合并所有 CSS 文本，按规则切分
const css = styles.join('\n');
const rules = css.split('}');
for (const r of rules) {
  if (/headline|nitem|news/i.test(r) && r.includes('{')) {
    console.log('>>>', r.trim().slice(0, 300) + '}');
  }
}
