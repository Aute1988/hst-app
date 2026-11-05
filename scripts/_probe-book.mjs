/**
 * 精确测量五档盘口每格内部 3 个 Text 的位置（找重叠）
 */
import { launch } from './_cdputil.mjs';

const RN = 'http://localhost:8081';
const b = await launch(9432);
const ev = b.ev;

await ev(`location.href='${RN}/?audit=1&route=Trade&code=600519&side=buy'`);
await new Promise((r) => setTimeout(r, 9000));

console.log(await ev(`(() => {
  const t=[...document.querySelectorAll('*')].find(e=>e.children.length===0 && /^买\\d$/.test((e.textContent||'').trim()));
  if(!t) return 'no 买1';
  // 找盘口容器
  let p=t;
  for(let i=0;i<10&&p.parentElement;i++){
    p=p.parentElement;
    const bg=getComputedStyle(p).backgroundColor;
    if(bg==='rgb(247, 248, 250)') break;
  }
  const cell=p.children[0];
  const cr=cell.getBoundingClientRect();
  const cs=getComputedStyle(cell);
  const spans=[...cell.children].map(c=>{
    const r=c.getBoundingClientRect();
    const s=getComputedStyle(c);
    return {t:(c.textContent||'').trim(), x:+r.left.toFixed(1), w:+r.width.toFixed(1), h:+r.height.toFixed(1),
            fs:s.fontSize, lh:s.lineHeight, ws:s.whiteSpace, fl:s.flex, minW:s.minWidth};
  });
  const cont=getComputedStyle(p);
  return JSON.stringify({
    cell:{x:+cr.left.toFixed(1),w:+cr.width.toFixed(1),h:+cr.height.toFixed(1), disp:cs.display, fd:cs.flexDirection, jc:cs.justifyContent, gap:cs.gap, wrap:cs.flexWrap},
    cont:{disp:cont.display, fd:cont.flexDirection, wrap:cont.flexWrap, gap:cont.gap, pad:cont.padding},
    spans
  },null,1);
})()`));

b.proc.kill();
process.exit(0);
