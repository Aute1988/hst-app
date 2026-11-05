import { launch } from './_cdputil.mjs';

const R = await launch(9716);
await R.send('Page.navigate', { url: 'http://localhost:8082/' });
for (let i = 0; i < 10; i++) {
  await new Promise((r) => setTimeout(r, 6000));
  const t = await R.ev(`document.body.innerText||''`);
  if ((t || '').length > 50) break;
}
await R.ev(`window.dispatchEvent(new CustomEvent('hst:set-tab',{detail:'watch'}))`);
await new Promise((r) => setTimeout(r, 2500));

console.log(JSON.stringify(await R.ev(`(() => {
  const text=[...document.querySelectorAll('div')].find(d=>d.children.length===0 && (d.textContent||'').trim()==='最新价');
  let node=text, chain=[];
  for(let i=0;i<6 && node;i++){
    const b=node.getBoundingClientRect(); const cs=getComputedStyle(node);
    chain.push({tag:node.tagName, cls:node.className, x:Math.round(b.left),y:Math.round(b.top),w:Math.round(b.width),h:Math.round(b.height),
      display:cs.display, flexDirection:cs.flexDirection, alignItems:cs.alignItems, flexWrap:cs.flexWrap, position:cs.position});
    node=node.parentElement;
  }
  return chain;
})()`), null, 1));
R.proc.kill();
process.exit(0);
