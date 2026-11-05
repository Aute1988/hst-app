import { launch } from './_cdputil.mjs';

const R = await launch(9704);
await R.send('Page.navigate', { url: 'http://localhost:8082/' });
for (let i = 0; i < 6; i++) {
  await new Promise((r) => setTimeout(r, 8000));
  const t = await R.ev(`document.body.innerText||''`);
  if ((t || '').length > 50) break;
}
await R.ev(`window.dispatchEvent(new CustomEvent('hst:set-tab',{detail:'watch'}))`);
await new Promise((r) => setTimeout(r, 2500));

// 找「港股」tab 并点击
const findTab = async (label, idx) => R.ev(`(() => {
  const els=[...document.querySelectorAll('*')].filter(e=>e.children.length===0 && (e.innerText||'').trim()==='${label}');
  if(!els.length) return null;
  const e=els[${idx}];
  const b=e.getBoundingClientRect();
  return {x:b.left+b.width/2,y:b.top+b.height/2};
})()`);
for (const label of ['港股', '美股']) {
  const p = await findTab(label, -1);
  console.log(label, 'tab at', JSON.stringify(p));
  if (p) { await R.click(p.x, p.y); await new Promise((r) => setTimeout(r, 1500)); }
  const t = await R.ev(`document.body.innerText||''`);
  // 提取 pager 区域
  console.log(label, 'section titles:', JSON.stringify(await R.ev(`(() => {
    const t=document.body.innerText.split('\\n').filter(x=>x==='A股'||x==='港股'||x==='美股'||x==='香港'||x==='美国');
    return t;
  })()`)));
  await R.shot(`scripts/_rn-watch-${label}.png`);
}
R.proc.kill();
process.exit(0);
