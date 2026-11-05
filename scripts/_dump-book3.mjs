/**
 * dump 盘口容器（bg #F7F8FA, kids=10）的直接子元素及其内部
 */
import { launch } from './_cdputil.mjs';

const RN = 'http://localhost:8081';
const b = await launch(9491);
const ev = b.ev;

await ev(`location.href='${RN}/?audit=1&route=Trade&code=600519&side=buy'`);
await new Promise((r) => setTimeout(r, 9000));

console.log(await ev(`(() => {
  let p=null;
  for(const el of document.querySelectorAll('*')){
    if(getComputedStyle(el).backgroundColor!=='rgb(247, 248, 250)') continue;
    if(el.children.length===10){ p=el; break; }
  }
  if(!p) return 'no book container';
  const pcs=getComputedStyle(p); console.log(JSON.stringify({cont:{disp:pcs.display,fd:pcs.flexDirection,wrap:pcs.flexWrap,gap:pcs.gap,colGap:pcs.columnGap,jc:pcs.justifyContent,pad:pcs.padding,w:Math.round(p.getBoundingClientRect().width)}},null,1)); const cells=[...p.children].map((c,i)=>{
    const cs=getComputedStyle(c);
    const r=c.getBoundingClientRect();
    const inner=[...c.querySelectorAll('*')].map(k=>{
      const kr=k.getBoundingClientRect();
      const kcs=getComputedStyle(k);
      return {tag:k.tagName, t:(k.textContent||'').trim().slice(0,12), x:Math.round(kr.left), w:Math.round(kr.width),
              fd:kcs.flexDirection, disp:kcs.display};
    });
    return {i, x:Math.round(r.left), y:Math.round(r.top), w:Math.round(r.width), h:Math.round(r.height),
            fd:cs.flexDirection, kids:c.children.length, inner};
  });
  return JSON.stringify(cells.slice(0,3),null,1);
})()`));

b.proc.kill();
process.exit(0);
