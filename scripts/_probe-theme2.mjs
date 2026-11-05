/**
 * 验证：切换主题/字号/涨跌色时，二级页 DOM 是否被**卸载重建**。
 *
 * 判定：在页面根节点上挂一个自定义属性，切主题后检查属性是否还在。
 *   属性还在 ⇒ 未重建（修复生效）
 *   属性没了 ⇒ 被重建（滑入动画会重播）
 */
import { launch } from './_cdputil.mjs';

const RN = 'http://localhost:8081';
const b = await launch(9451);
const ev = b.ev;

await ev(`location.href='${RN}/?audit=1&route=Settings'`);
await new Promise((r) => setTimeout(r, 9000));

const mark = () => ev(`(() => {
  const el=document.querySelector('[data-testid="route-Settings"]');
  if(!el) return 'no el';
  el.setAttribute('data-probe-marker','alive');
  return 'marked';
})()`);

const check = () => ev(`(() => {
  const el=document.querySelector('[data-testid="route-Settings"]');
  if(!el) return 'REMOVED';
  return el.getAttribute('data-probe-marker')==='alive' ? 'ALIVE' : 'REBUILT';
})()`);

const clickByText = async (txt) => {
  const p = await ev(`(() => {
    const e=[...document.querySelectorAll('*')].filter(x=>x.children.length===0 && (x.textContent||'').trim()===${JSON.stringify(txt)})[0];
    if(!e) return null;
    const r=e.getBoundingClientRect();
    return {x:r.left+r.width/2, y:r.top+r.height/2};
  })()`);
  if (!p) { console.log('  未找到', txt); return; }
  await b.click(p.x, p.y);
  await new Promise((r) => setTimeout(r, 1200));
};

console.log('标记:', await mark());
for (const t of ['浅灰', '鎏金', '暗夜', '白金']) {
  await clickByText(t);
  console.log(`切换「${t}」→ 页面节点: ${await check()}`);
}
await clickByText('绿涨红跌');
console.log('切换涨跌色 → 页面节点:', await check());
await clickByText('小');
console.log('切换字号「小」 → 页面节点:', await check());

b.proc.kill();
process.exit(0);
