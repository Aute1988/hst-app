import { launch } from './_cdputil.mjs';

const R = await launch(9712);
await R.send('Page.navigate', { url: 'http://localhost:8082/' });
for (let i = 0; i < 10; i++) {
  await new Promise((r) => setTimeout(r, 6000));
  const t = await R.ev(`document.body.innerText||''`);
  if ((t || '').length > 50) break;
}
await R.ev(`window.dispatchEvent(new CustomEvent('hst:set-tab',{detail:'watch'}))`);
await new Promise((r) => setTimeout(r, 2500));

const dump = await R.ev(`(() => {
  const out = {};
  // 登录条按钮
  const btn=[...document.querySelectorAll('div')].filter(d=>d.children.length===0 && (d.textContent||'').trim()==='去登录');
  if(btn.length){ const b=btn[0].getBoundingClientRect(); const p=btn[0].parentElement; const pb=p.getBoundingClientRect();
    const pcs=getComputedStyle(p);
    out.loginBtn={x:Math.round(pb.left),y:Math.round(pb.top),w:Math.round(pb.width),h:Math.round(pb.height)};
    out.loginBtnStyle={bg:pcs.backgroundImage,bgColor:pcs.backgroundColor,shadow:pcs.boxShadow,radius:pcs.borderRadius,padding:pcs.padding,fontSize:pcs.fontSize};
    const inner=[...p.children].map(c=>{const cs=getComputedStyle(c);const cb=c.getBoundingClientRect();return {t:(c.textContent||'').trim().slice(0,10),pos:cs.position,bg:cs.backgroundImage,fill:cs.background.slice(0,60),x:Math.round(cb.left),y:Math.round(cb.top),w:Math.round(cb.width),h:Math.round(cb.height)};});
    out.loginBtnChildren=inner;
  }
  // cols
  const cols=[...document.querySelectorAll('div')].filter(d=>d.children.length===0 && (d.textContent||'').trim()==='最新价');
  if(cols.length){ const c=cols[0].parentElement; const cb=c.getBoundingClientRect();
    out.cols={x:Math.round(cb.left),y:Math.round(cb.top),w:Math.round(cb.width),h:Math.round(cb.height),display:getComputedStyle(c).display,flexDirection:getComputedStyle(c).flexDirection,gap:getComputedStyle(c).gap};
    out.colItems=[...c.children].map(k=>{const kb=k.getBoundingClientRect();const ks=getComputedStyle(k);return {t:(k.textContent||'').trim(),x:Math.round(kb.left),y:Math.round(kb.top),w:Math.round(kb.width),h:Math.round(kb.height),display:ks.display,flexDirection:ks.flexDirection,alignItems:ks.alignItems};});
    // 箭头子元素
    out.arrows=[...c.querySelectorAll('*')].map(k=>{const kb=k.getBoundingClientRect();const ks=getComputedStyle(k);return {tag:k.tagName,x:Math.round(kb.left),y:Math.round(kb.top),w:Math.round(kb.width),h:Math.round(kb.height),bLeft:ks.borderLeftWidth+' '+ks.borderLeftColor,bRight:ks.borderRightWidth,bBottom:ks.borderBottomWidth+' '+ks.borderBottomColor,tr:ks.transform};});
  }
  return out;
})()`);
console.log(JSON.stringify(dump, null, 1));
await R.shot('scripts/_rn-lbar.png');
R.proc.kill();
process.exit(0);
