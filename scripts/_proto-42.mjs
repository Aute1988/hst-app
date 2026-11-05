/**
 * 实测原型「下单面板·A股限价」(42) 的结构与几何
 */
import { launch } from './_cdputil.mjs';

const b = await launch(9420);
const ev = b.ev;

await ev(`location.href='http://localhost:8912/组件/弹层/42_下单面板·A股限价.html'`);
await new Promise((r) => setTimeout(r, 4000));

console.log('TEXT:', await ev(`document.body.innerText.replace(/\\n+/g,' | ').slice(0,600)`));

const geo = await ev(`(() => {
  const box = (sel) => {
    const el=document.querySelector(sel);
    if(!el) return null;
    const r=el.getBoundingClientRect();
    const cs=getComputedStyle(el);
    return {sel, x:+r.left.toFixed(1), y:+r.top.toFixed(1), w:+r.width.toFixed(1), h:+r.height.toFixed(1),
            fs:cs.fontSize, fw:cs.fontWeight, color:cs.color, bg:cs.backgroundColor, disp:cs.display,
            gap:cs.gap, pad:cs.padding, radius:cs.borderRadius, lh:cs.lineHeight};
  };
  const sels=['.sheet','.ts-head','.ts-seg','.ts-seg i','.ts-stock','.ts-ob','.ts-ob .ob','.ts-price','.ts-qty','.ts-btn','.ts-submit','.ts-ob-row','.ts-ob .n','.ts-ob .v','.ts-row'];
  const out={};
  for(const s of sels) out[s]=box(s);
  // 所有 class
  const cls=new Set();
  document.querySelectorAll('*').forEach(e=>{ (e.className||'').toString().split(/\\s+/).forEach(c=>{ if(c) cls.add(c); }); });
  out.__classes=[...cls].sort();
  return JSON.stringify(out,null,1);
})()`);
console.log(geo);
await b.shot('.tmp-proto-42.png');
b.proc.kill();
process.exit(0);
