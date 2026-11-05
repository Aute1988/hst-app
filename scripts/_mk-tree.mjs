import { launch } from './_cdputil.mjs';

const PORT = Number(process.env.PORT || 9418);
const b = await launch(PORT);
await b.send('Page.navigate', { url: process.env.RN || 'http://localhost:8082/?tab=market' });
await new Promise((r) => setTimeout(r, 14000));

const expr = `(() => {
  const dump = (el, depth, out) => {
    if (depth > 7) return;
    for (const c of el.children) {
      const r = c.getBoundingClientRect();
      const cs = getComputedStyle(c);
      const cls = typeof c.className === 'string' ? c.className : '';
      out.push({
        d: depth,
        cls: cls.slice(0, 70),
        text: (c.textContent || '').slice(0, 24),
        x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1),
        br: cs.borderRadius, bg: cs.backgroundColor,
      });
      dump(c, depth + 1, out);
    }
  };
  const out = [];
  const sc = [...document.querySelectorAll('div')].find(e => {
    const cs = getComputedStyle(e);
    return cs.overflowY === 'auto' && e.getBoundingClientRect().height > 300;
  });
  dump(sc, 0, out);
  return JSON.stringify(out.filter(o => o.h <= 26));
})()`;
console.log(await b.ev(expr));
b.ws.close();
b.proc.kill();
process.exit(0);
