/**
 * 验证：横屏页 K 线分页 ScrollView 的 scrollLeft 是否随点击变化
 */
import { launch } from './_cdputil.mjs';

const RN = 'http://localhost:8081';
const b = await launch(9504);
const ev = b.ev;

await ev(`location.href='${RN}/?audit=1&route=Landscape'`);
await new Promise((r) => setTimeout(r, 10000));

/** 找横向滚动容器（scrollWidth > clientWidth） */
const info = () => ev(`(() => {
  const cands=[...document.querySelectorAll('*')].filter(e=>{
    const cs=getComputedStyle(e);
    return (cs.overflowX==='scroll'||cs.overflowX==='auto') && e.scrollWidth > e.clientWidth+10;
  });
  return JSON.stringify(cands.map(c=>({
    cls:(c.className||'').toString().slice(0,40),
    scrollLeft:Math.round(c.scrollLeft), scrollWidth:Math.round(c.scrollWidth), clientWidth:Math.round(c.clientWidth),
    kids:c.children.length,
    firstKidX: c.children[0]?Math.round(c.children[0].getBoundingClientRect().left):null,
  })));
})()`);

console.log('初始:', await info());

const title = () => ev(`document.body.innerText.split('\\n').filter(x=>x.trim()).slice(0,4).join(' | ')`);

for (const name of ['中国平安', '招商银行']) {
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
  console.log('点击「' + name + '」→', await title());
  console.log('   容器:', await info());
}

await b.shot('.tmp-ls-scroll.png');
b.proc.kill();
process.exit(0);
