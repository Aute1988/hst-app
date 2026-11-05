/**
 * 验证：横屏页点击底部股票列表 ⇒ 可见的 K 线是否切换
 *
 * 判定方式：找出横向 ScrollView 中**与视口左边缘重合**的那一页 SVG，
 *           比较其形状指纹在点击前后是否变化。
 */
import { launch } from './_cdputil.mjs';

const RN = 'http://localhost:8081';
const b = await launch(9503);
const ev = b.ev;

await ev(`location.href='${RN}/?audit=1&route=Landscape'`);
await new Promise((r) => setTimeout(r, 10000));

/** 找出所有 120-rect 的 svg 及其 x 坐标（判断哪页在最左） */
const pages = () => ev(`(() => {
  const svgs=[...document.querySelectorAll('svg')].filter(s=>s.querySelectorAll('rect').length===120);
  const info=svgs.map(s=>{
    const r=s.getBoundingClientRect();
    const rs=[...s.querySelectorAll('rect')].slice(0,30);
    const sig=rs.map(x=>(x.getAttribute('y')||'')+'/'+(x.getAttribute('height')||'')).join(',');
    return {x:Math.round(r.left), sig};
  });
  // 最左边（可见）的那一页
  info.sort((a,b)=>a.x-b.x);
  return {count:info.length, visible:info[0]?info[0].sig:null, firstX:info[0]?info[0].x:null, allX:info.slice(0,5).map(i=>i.x)};
})()`);

const title = () => ev(`document.body.innerText.split('\\n').filter(x=>x.trim()).slice(0,4).join(' | ')`);

const p0 = await pages();
console.log('初始:', JSON.stringify(p0.allX), '| 标题:', await title());

for (const name of ['中国平安', '招商银行', '贵州茅台']) {
  const pos = await ev(`(() => {
    const els=[...document.querySelectorAll('*')].filter(x=>x.children.length===0 && (x.textContent||'').trim()===${JSON.stringify(name)});
    let best=null;
    for(const e of els){
      const r=e.getBoundingClientRect();
      if(r.width<=0||r.height<=0||r.left<0||r.top<0) continue;
      if(!best||r.width*r.height>best.area) best={x:r.left+r.width/2,y:r.top+r.height/2,area:r.width*r.height};
    }
    return best;
  })()`);
  if (!pos) { console.log('未找到', name); continue; }
  await b.click(pos.x, pos.y);
  await new Promise((r) => setTimeout(r, 1800));
  const p = await pages();
  const changed = p.visible !== p0.visible;
  console.log('点击「' + name + '」→ 标题:', await title());
  console.log('   可见页 x:', p.firstX, '| K线:', changed ? '✅ 已切换' : '❌ 未切换');
  await b.shot('.tmp-ls-' + name + '.png');
}

b.proc.kill();
process.exit(0);
