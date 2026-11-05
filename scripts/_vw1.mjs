import { launch } from './_cdputil.mjs';

const P = await launch(9701);
await P.send('Page.navigate', { url: 'http://localhost:9455/20261102.html' });
await new Promise((r) => setTimeout(r, 2500));
await P.ev(`switchTab('watch')`);
await new Promise((r) => setTimeout(r, 800));

// 登录条按钮
console.log('LOGIN BTN:', JSON.stringify(await P.ev(`(() => {
  const b=document.querySelector('.loginbar .btn-o');
  const cs=getComputedStyle(b);
  const r=b.getBoundingClientRect();
  return {text:b.innerText.trim(), bg:cs.backgroundImage, bgColor:cs.backgroundColor, shadow:cs.boxShadow, radius:cs.borderRadius, fontSize:cs.fontSize, padding:cs.padding, w:r.width, h:r.height, x:r.left, y:r.top};
})()`)));

// cols 列头
console.log('COLS:', JSON.stringify(await P.ev(`(() => {
  const c=document.querySelector('.lbar .cols');
  const spans=[...c.querySelectorAll('span')].map(s=>{
    const cs=getComputedStyle(s);
    const r=s.getBoundingClientRect();
    const after=getComputedStyle(s,'::after');
    return {text:s.innerText.trim(), display:cs.display, fontSize:cs.fontSize, color:cs.color, x:r.left,y:r.top,w:r.width,h:r.height,
      afterContent:after.content, afterDisplay:after.display, afterBorder:after.border, afterTransform:after.transform, afterML:after.marginLeft};
  });
  const r=c.getBoundingClientRect();
  return {gap:getComputedStyle(c).gap, marginLeft:getComputedStyle(c).marginLeft, x:r.left,y:r.top,w:r.width,h:r.height, spans};
})()`)));

// 港股 tab 下的指数卡
console.log('HK TAB idx:', await P.ev(`(() => { setW('港股'); return null; })()`));
await new Promise((r) => setTimeout(r, 600));
console.log('HK pager:', JSON.stringify(await P.ev(`(() => {
  const pgs=[...document.querySelectorAll('#wPager .pg')].map(p=>{
    const b=p.querySelector('.sec-h b');
    return {title:b?b.innerText:'', cards:[...p.querySelectorAll('.icard')].map(c=>({n:c.querySelector('.n').innerText, p:c.querySelector('.p').innerText, c:c.querySelector('.c').innerText}))};
  });
  return pgs;
})()`)));
console.log('US TAB idx:', await P.ev(`(() => { setW('美股'); return null; })()`));
await new Promise((r) => setTimeout(r, 600));
console.log('US pager:', JSON.stringify(await P.ev(`(() => {
  const pgs=[...document.querySelectorAll('#wPager .pg')].map(p=>{
    const b=p.querySelector('.sec-h b');
    return {title:b?b.innerText:'', cards:[...p.querySelectorAll('.icard')].map(c=>({n:c.querySelector('.n').innerText, p:c.querySelector('.p').innerText, c:c.querySelector('.c').innerText}))};
  });
  return pgs;
})()`)));
await P.ev(`(() => { setW('全部'); return null; })()`);
await new Promise((r) => setTimeout(r, 500));
await P.shot('scripts/_p-watch.png');
P.proc.kill();
process.exit(0);
