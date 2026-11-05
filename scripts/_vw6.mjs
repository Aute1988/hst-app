import { launch } from './_cdputil.mjs';

const R = await launch(9711);
await R.send('Page.navigate', { url: 'http://localhost:8082/' });
for (let i = 0; i < 10; i++) {
  await new Promise((r) => setTimeout(r, 6000));
  const t = await R.ev(`document.body.innerText||''`);
  if ((t || '').length > 50) break;
}
await R.ev(`window.dispatchEvent(new CustomEvent('hst:set-tab',{detail:'watch'}))`);
await new Promise((r) => setTimeout(r, 2500));

const tabAt = async (label) => R.ev(`(() => {
  const els=[...document.querySelectorAll('div,span')].filter(e=>e.children.length===0 && (e.textContent||'').trim()==='${label}');
  const e=els[0]; if(!e) return null;
  const b=e.getBoundingClientRect();
  return {x:b.left+b.width/2,y:b.top+b.height/2};
})()`);

for (const label of ['港股', '美股']) {
  const p = await tabAt(label);
  console.log('tab', label, JSON.stringify(p));
  await R.click(p.x, p.y);
  await new Promise((r) => setTimeout(r, 1800));
  const info = await R.ev(`(() => {
    const txt=document.body.innerText;
    // 找出登录条之后第一段
    const i=txt.indexOf('新用户登录查看港美股实时行情');
    return txt.slice(i, i+400);
  })()`);
  console.log(label, '=>', JSON.stringify(info));
  await R.shot(`scripts/_rn-watch-${label}.png`);
}
R.proc.kill();
process.exit(0);
