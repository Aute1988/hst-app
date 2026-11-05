import { launch } from './_cdputil.mjs';

const R = await launch(9710);
await R.send('Page.navigate', { url: 'http://localhost:8082/' });
for (let i = 0; i < 10; i++) {
  await new Promise((r) => setTimeout(r, 6000));
  const t = await R.ev(`document.body.innerText||''`);
  if ((t || '').length > 50) break;
}
await R.ev(`window.dispatchEvent(new CustomEvent('hst:set-tab',{detail:'watch'}))`);
await new Promise((r) => setTimeout(r, 2500));

console.log(JSON.stringify(await R.ev(`(() => {
  const els=[...document.querySelectorAll('div,span')].filter(e=>e.children.length===0 && ['港股','美股'].includes((e.textContent||'').trim()));
  return els.map(e=>{const b=e.getBoundingClientRect(); return {t:e.textContent.trim(), tag:e.tagName, x:Math.round(b.left), y:Math.round(b.top), w:Math.round(b.width), h:Math.round(b.height)};});
})()`)));
R.proc.kill();
process.exit(0);
