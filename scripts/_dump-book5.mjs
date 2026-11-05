/**
 * dump 新版盘口结构（两列）
 */
import { launch } from './_cdputil.mjs';

const RN = 'http://localhost:8081';
const b = await launch(9493);
const ev = b.ev;

await ev(`location.href='${RN}/?audit=1&route=Trade&code=600519&side=buy'`);
await new Promise((r) => setTimeout(r, 9000));

console.log(await ev(`(() => {
  const e=[...document.querySelectorAll('*')].find(x=>x.children.length===0 && (x.textContent||'').trim()==='买1');
  if(!e) return 'no 买1';
  let p=e; const chain=[];
  for(let i=0;i<8&&p;i++){
    const cs=getComputedStyle(p); const r=p.getBoundingClientRect();
    chain.push({tag:p.tagName, kids:p.children.length, fd:cs.flexDirection, jc:cs.justifyContent,
      bg:cs.backgroundColor, x:Math.round(r.left), y:Math.round(r.top), w:Math.round(r.width), h:Math.round(r.height),
      texts:[...p.children].map(c=>(c.textContent||'').trim().slice(0,8))});
    p=p.parentElement;
  }
  return JSON.stringify(chain,null,1);
})()`));

b.proc.kill();
process.exit(0);
