/**
 * 实测：1) 限价单/市价单能否切换  2) 五档盘口几何
 */
import { launch, locate, clickAt } from './_cdputil.mjs';

const RN = 'http://localhost:8081';
const b = await launch(9430);
const ev = b.ev;

const url = `${RN}/?audit=1&route=Trade&code=600519&side=buy`;
await ev(`location.href='${url}'`);
await new Promise((r) => setTimeout(r, 9000));

/** 找「限价单」「市价单」按钮 */
const seg = () => ev(`(() => {
  const out={};
  for(const t of ['买入','卖出','限价单','市价单','价格','数量']){
    const els=[...document.querySelectorAll('*')].filter(e=>e.children.length===0 && (e.textContent||'').trim()===t);
    if(!els.length){ out[t]=null; continue; }
    const e=els[0]; const r=e.getBoundingClientRect();
    let p=e, best=e;
    for(let i=0;i<4&&p.parentElement;i++){p=p.parentElement; if(p.style&&p.style.backgroundColor&&p.style.backgroundColor!=='rgba(0, 0, 0, 0)') best=p;}
    const cs=getComputedStyle(best);
    out[t]={x:r.left+r.width/2, y:r.top+r.height/2, w:+r.width.toFixed(1), h:+r.height.toFixed(1),
            bg:cs.backgroundColor, color:cs.color, disabled:best.getAttribute('aria-disabled'),
            op:cs.opacity, pe:cs.pointerEvents};
  }
  return JSON.stringify(out,null,1);
})()`);

console.log('=== 初始 ===');
console.log(await seg());

// 点「市价单」
const p = await locate(b, '市价单', { exact: true });
console.log('市价单位置:', JSON.stringify(p));
if (p) {
  await clickAt(b, p, 1200);
  console.log('=== 点击「市价单」后 ===');
  console.log(await seg());
  console.log('TEXT:', await ev(`document.body.innerText.replace(/\\n+/g,' | ').slice(-400)`));
}

// 五档盘口几何
console.log('=== 五档盘口 ===');
console.log(await ev(`(() => {
  const t=[...document.querySelectorAll('*')].find(e=>e.children.length===0 && /^买\\d$/.test((e.textContent||'').trim()));
  if(!t) return 'no 买1';
  let p=t;
  for(let i=0;i<8&&p.parentElement;i++){ p=p.parentElement; if(p.style && p.style.backgroundColor==='rgb(247, 248, 250)') break; }
  const r=p.getBoundingClientRect();
  const cs=getComputedStyle(p);
  const kids=[...p.children].map(c=>{const cr=c.getBoundingClientRect(); return {x:+cr.left.toFixed(1),y:+cr.top.toFixed(1),w:+cr.width.toFixed(1),h:+cr.height.toFixed(1),t:(c.innerText||'').replace(/\\n/g,' ')};});
  return JSON.stringify({box:{x:+r.left.toFixed(1),y:+r.top.toFixed(1),w:+r.width.toFixed(1),h:+r.height.toFixed(1)}, disp:cs.display, cols:cs.gridTemplateColumns, gap:cs.gap, kids},null,1);
})()`));

await b.shot('.tmp-trade-click.png');
b.proc.kill();
process.exit(0);
