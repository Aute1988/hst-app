/**
 * dump 交易弹窗中盘口区域的 DOM 结构
 */
import { launch } from './_cdputil.mjs';

const RN = 'http://localhost:8081';
const b = await launch(9490);
const ev = b.ev;

await ev(`location.href='${RN}/?audit=1&route=Trade&code=600519&side=buy'`);
await new Promise((r) => setTimeout(r, 9000));

console.log(await ev(`(() => {
  const e=[...document.querySelectorAll('*')].find(x=>x.children.length===0 && (x.textContent||'').trim()==='买1');
  if(!e) return 'no 买1';
  let p=e;
  const chain=[];
  for(let i=0;i<7&&p;i++){
    const cs=getComputedStyle(p);
    const r=p.getBoundingClientRect();
    chain.push({
      tag:p.tagName, cls:(p.className||'').toString().slice(0,30),
      kids:p.children.length, bg:cs.backgroundColor, disp:cs.display, fd:cs.flexDirection,
      wrap:cs.flexWrap, w:Math.round(r.width), h:Math.round(r.height), x:Math.round(r.left), y:Math.round(r.top),
    });
    p=p.parentElement;
  }
  return JSON.stringify(chain,null,1);
})()`));

b.proc.kill();
process.exit(0);
