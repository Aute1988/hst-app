import { launch } from './_cdputil.mjs';

const PORT = Number(process.env.PORT || 9412);
const b = await launch(PORT);
const RN = process.env.RN || 'http://localhost:8082/?tab=market';
await b.send('Page.navigate', { url: RN });
await new Promise((r) => setTimeout(r, 14000));

const expr = `(() => {
  const txt = document.body.innerText;
  const hotIdx = txt.indexOf('热门A股');
  const hotUs = txt.indexOf('热门美股');
  const hotHk = txt.indexOf('热门港股');
  const pick = (i) => i >= 0 ? txt.slice(i, i + 900) : null;
  return JSON.stringify({
    hotA: pick(hotIdx),
    hotHK: pick(hotHk),
    hotUS: pick(hotUs),
    hasHotTitle: hotIdx,
  }, null, 1);
})()`;
console.log(await b.ev(expr));
await b.shot(process.env.OUT || '.tmp-mk-rn.png');
b.ws.close();
b.proc.kill();
process.exit(0);
