/**
 * 实测设置页：头像弹层六个备选项布局
 */
import { launch } from './_cdputil.mjs';

const RN = 'http://localhost:8081';
const b = await launch(9440);
const ev = b.ev;

await ev(`location.href='${RN}/?audit=1&route=Settings'`);
await new Promise((r) => setTimeout(r, 9000));

console.log('设置页文本:', await ev(`document.body.innerText.replace(/\\n+/g,' | ').slice(0,500)`));

// 找「头像」行并点击
const pos = await ev(`(() => {
  const e=[...document.querySelectorAll('*')].filter(x=>x.children.length===0 && (x.textContent||'').trim()==='头像')[0];
  if(!e) return null;
  const r=e.getBoundingClientRect();
  return {x:r.left+r.width/2, y:r.top+r.height/2};
})()`);
console.log('头像行:', JSON.stringify(pos));
if (pos) {
  await b.click(pos.x, pos.y);
  await new Promise((r) => setTimeout(r, 2000));
  console.log('弹层文本:', await ev(`document.body.innerText.replace(/\\n+/g,' | ').slice(-300)`));
  console.log('头像网格:', await ev(`(() => {
    const c=[...document.querySelectorAll('*')].find(e=>e.children.length===6 && [...e.children].every(ch=>ch.textContent.trim().length===1));
    if(!c) return 'no grid';
    const r=c.getBoundingClientRect();
    const cs=getComputedStyle(c);
    return JSON.stringify({
      grid:{x:+r.left.toFixed(1),y:+r.top.toFixed(1),w:+r.width.toFixed(1),h:+r.height.toFixed(1),disp:cs.display,fd:cs.flexDirection,wrap:cs.flexWrap,gap:cs.gap},
      items:[...c.children].map(ch=>{const cr=ch.getBoundingClientRect(); return {t:ch.textContent.trim(),x:+cr.left.toFixed(1),y:+cr.top.toFixed(1),w:+cr.width.toFixed(1)};})
    },null,1);
  })()`));
  await b.shot('.tmp-avatar-sheet.png');
}
b.proc.kill();
process.exit(0);
