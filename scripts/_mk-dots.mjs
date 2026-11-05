import { launch } from './_cdputil.mjs';

const PORT = Number(process.env.PORT || 9415);
const b = await launch(PORT);
await b.send('Page.navigate', { url: process.env.RN || 'http://localhost:8082/?tab=market' });
await new Promise((r) => setTimeout(r, 14000));

const expr = `(() => {
  // 列出 market 页中所有尺寸 <= 20 且近似圆形的元素
  const out = [];
  for (const e of document.querySelectorAll('*')) {
    const r = e.getBoundingClientRect();
    const cs = getComputedStyle(e);
    if (r.width >= 3 && r.width <= 20 && Math.abs(r.width - r.height) <= 2 && cs.borderRadius !== '0px') {
      out.push({ w: +r.width.toFixed(1), h: +r.height.toFixed(1), br: cs.borderRadius, bg: cs.backgroundColor, x: +r.x.toFixed(1), y: +r.y.toFixed(1) });
    }
  }
  return JSON.stringify(out);
})()`;
console.log(await b.ev(expr));
await b.shot(process.env.OUT || '.tmp-mk-rn.png');
b.ws.close();
b.proc.kill();
process.exit(0);
