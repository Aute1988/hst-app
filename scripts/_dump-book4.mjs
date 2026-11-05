/**
 * dump 盘口全部 10 个格子的位置
 */
import { launch } from './_cdputil.mjs';

const RN = 'http://localhost:8081';
const b = await launch(9492);
const ev = b.ev;

await ev(`location.href='${RN}/?audit=1&route=Trade&code=600519&side=buy'`);
await new Promise((r) => setTimeout(r, 9000));

console.log(await ev(`(() => {
  let p=null;
  for(const el of document.querySelectorAll('*')){
    if(getComputedStyle(el).backgroundColor!=='rgb(247, 248, 250)') continue;
    if(el.children.length===10){ p=el; break; }
  }
  if(!p) return 'no container';
  const pcs=getComputedStyle(p);
  const cells=[...p.children].map((c,i)=>{
    const r=c.getBoundingClientRect();
    const leaf=[...c.querySelectorAll('*')].filter(k=>k.children.length===0 && (k.textContent||'').trim());
    return {i, x:Math.round(r.left), y:Math.round(r.top), w:Math.round(r.width), h:Math.round(r.height),
            txt:leaf.map(k=>k.textContent.trim()).join('/')};
  });
  return JSON.stringify({
    cont: {disp:pcs.display, fd:pcs.flexDirection, wrap:pcs.flexWrap, gap:pcs.gap, jc:pcs.justifyContent,
            w:Math.round(p.getBoundingClientRect().width), h:Math.round(p.getBoundingClientRect().height)},
    cells
  },null,1);
})()`));

await b.shot('.tmp-book-dump.png');
b.proc.kill();
process.exit(0);
