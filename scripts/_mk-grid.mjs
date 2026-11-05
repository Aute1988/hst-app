import { launch } from './_cdputil.mjs';

const PORT = Number(process.env.PORT || 9414);
const b = await launch(PORT);
await b.send('Page.navigate', { url: process.env.RN || 'http://localhost:8082/?tab=market' });
await new Promise((r) => setTimeout(r, 14000));

const expr = `(() => {
  const all = [...document.querySelectorAll('div')];
  // 找到含 "在线客服" 的最小元素
  let target = null;
  for (const e of all) {
    if (e.textContent && e.textContent.trim() === '在线客服') { target = e; break; }
  }
  if (!target) return 'not found';
  // 向上找到包含整个宫格的容器
  let anc = target;
  for (let i = 0; i < 12 && anc.parentElement; i++) {
    anc = anc.parentElement;
    const r = anc.getBoundingClientRect();
    if (r.height > 200) break;
  }
  const r = anc.getBoundingClientRect();
  const cs = getComputedStyle(anc);
  return JSON.stringify({
    ancClass: anc.className,
    rect: { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) },
    display: cs.display, flexWrap: cs.flexWrap, gap: cs.gap, padding: cs.padding,
    children: [...anc.children].map(c => {
      const cr = c.getBoundingClientRect();
      const ccs = getComputedStyle(c);
      return {
        cls: (c.className||'').slice(0,80),
        text: (c.textContent||'').slice(0,20),
        x: +cr.x.toFixed(1), y: +cr.y.toFixed(1), w: +cr.width.toFixed(1), h: +cr.height.toFixed(1),
        br: ccs.borderRadius, bg: ccs.backgroundColor,
      };
    }),
  }, null, 1);
})()`;
console.log(await b.ev(expr));
b.ws.close();
b.proc.kill();
process.exit(0);
