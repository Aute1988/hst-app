/**
 * 提取原型 42_下单面板 的完整 CSS
 */
import fs from 'node:fs';
const s = fs.readFileSync('组件/弹层/42_下单面板·A股限价.html', 'utf8');
// 提取 <style> 内容
const styles = [...s.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');
// 只打印 .ts- / .ob 相关
const rules = styles.match(/[^{}]*\{[^{}]*\}/g) || [];
for (const r of rules) {
  if (/\.(ts-|ob|chip|fi|up|down|ask|bid|num|n\b)/.test(r)) console.log(r.trim());
}
