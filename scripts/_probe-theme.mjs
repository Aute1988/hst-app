/**
 * 验证：切换主题 / 字号 / 涨跌色时，二级页是否重播滑入动画
 *
 * 判定：`.sub` 动画容器（testID="route-Settings"）的 transform
 *      在点击前后是否保持 translateX(0)（不回到 translateX(100%)）
 */
import { launch } from './_cdputil.mjs';

const RN = 'http://localhost:8081';
const b = await launch(9450);
const ev = b.ev;

await ev(`location.href='${RN}/?audit=1&route=Settings'`);
await new Promise((r) => setTimeout(r, 9000));

const slideState = () => ev(`(() => {
  const el=document.querySelector('[data-testid="route-Settings"]');
  if(!el) return 'no el';
  const cs=getComputedStyle(el);
  return {tr:cs.transform, w:el.getBoundingClientRect().width};
})()`);

console.log('初始:', JSON.stringify(await slideState()));

// 监听 transform 变化
await ev(`(() => {
  window.__log=[];
  const el=document.querySelector('[data-testid="route-Settings"]');
  window.__mo=new MutationObserver(()=>{ window.__log.push(getComputedStyle(el).transform); });
  window.__mo.observe(el,{attributes:true,attributeFilter:['style']});
  return 1;
})()`);

const clickByText = async (txt) => {
  const p = await ev(`(() => {
    const e=[...document.querySelectorAll('*')].filter(x=>x.children.length===0 && (x.textContent||'').trim()===${JSON.stringify(txt)})[0];
    if(!e) return null;
    const r=e.getBoundingClientRect();
    return {x:r.left+r.width/2, y:r.top+r.height/2};
  })()`);
  if (!p) { console.log('未找到', txt); return; }
  await b.click(p.x, p.y);
  await new Promise((r) => setTimeout(r, 1500));
};

for (const t of ['浅灰', '鎏金', '暗夜', '白金', '纯白']) {
  await clickByText(t);
  const log = await ev(`JSON.stringify(window.__log.slice(-6))`);
  console.log(`切换「${t}」→ transform 采样: ${log}`);
  console.log(`   当前: ${JSON.stringify(await slideState())}`);
}

await ev(`window.__log=[]`);
await clickByText('绿涨红跌');
console.log('切换涨跌色 → ', await ev(`JSON.stringify(window.__log.slice(-6))`));
await clickByText('红涨绿跌');

await ev(`window.__log=[]`);
await clickByText('小');
console.log('切换字号 → ', await ev(`JSON.stringify(window.__log.slice(-6))`));

await b.shot('.tmp-settings-after.png');
b.proc.kill();
process.exit(0);
