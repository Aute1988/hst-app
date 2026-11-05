/**
 * 验证：横屏页点击底部股票列表 ⇒ K 线是否切换到该股票
 */
import { launch } from './_cdputil.mjs';

const RN = 'http://localhost:8081';
const b = await launch(9502);
const ev = b.ev;

await ev(`location.href='${RN}/?audit=1&route=Landscape'`);
await new Promise((r) => setTimeout(r, 10000));

/** 取当前页 K 线的形状指纹（第一页 = 可见页） */
const visibleSig = () => ev(`(() => {
  // 找到横向 ScrollView 里第一页的 svg
  const svgs=[...document.querySelectorAll('svg')].filter(s=>s.querySelectorAll('rect').length===120);
  if(!svgs.length) return 'no svg';
  const s=svgs[0];
  const rs=[...s.querySelectorAll('rect')].slice(0,40);
  return rs.map(r=>(r.getAttribute('y')||'')+'/'+(r.getAttribute('height')||'')).join(',');
})()`);

const title = () => ev(`(() => {
  const t=document.body.innerText.split('\\n').filter(x=>x.trim());
  return t.slice(0,4).join(' | ');
})()`);

console.log('初始标题:', await title());
const sig0 = await visibleSig();
console.log('初始 K 线指纹(前80):', sig0.slice(0, 80));

// 点击底部列表的某个股票（列表在旋转后位于视觉左侧）
for (const name of ['中国平安', '招商银行']) {
  const pos = await ev(`(() => {
    const els=[...document.querySelectorAll('*')].filter(x=>x.children.length===0 && (x.textContent||'').trim()===${JSON.stringify(name)});
    if(!els.length) return null;
    // 取 x/y 都在可视范围内、且面积最大的那个
    let best=null;
    for(const e of els){
      const r=e.getBoundingClientRect();
      if(r.width<=0||r.height<=0) continue;
      if(r.left<0||r.top<0) continue;
      if(!best||r.width*r.height>best.area) best={x:r.left+r.width/2,y:r.top+r.height/2,area:r.width*r.height};
    }
    return best;
  })()`);
  console.log('点击「' + name + '」位置:', JSON.stringify(pos));
  if (pos) {
    await b.click(pos.x, pos.y);
    await new Promise((r) => setTimeout(r, 1800));
    const sig = await visibleSig();
    console.log('  切换后标题:', await title());
    console.log('  K 线指纹变化:', sig !== sig0 ? '✅ 已变化' : '❌ 未变化');
    console.log('  新指纹(前80):', sig.slice(0, 80));
  }
  await b.shot('.tmp-landscape-fix.png');
}

b.proc.kill();
process.exit(0);
