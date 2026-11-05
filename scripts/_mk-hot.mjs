import { launch } from './_cdputil.mjs';

const PORT = Number(process.env.PORT || 9420);
const b = await launch(PORT);
await b.send('Page.navigate', { url: 'http://localhost:8082/?tab=market' });
await new Promise((r) => setTimeout(r, 14000));

// 点击市场页 tab：A股/港股/美股
const clickTab = async (label) => {
  const p = await b.ev(`(() => {
    const els = [...document.querySelectorAll('*')].filter(e => e.children.length === 0 && (e.textContent||'').trim() === ${JSON.stringify(label)});
    let best = null;
    for (const e of els) {
      const r = e.getBoundingClientRect();
      if (r.top < 140 && r.top > 60 && r.width > 10) { best = r; break; }
    }
    if (!best) return null;
    return { x: best.left + best.width/2, y: best.top + best.height/2 };
  })()`);
  if (!p) { console.log('tab not found', label); return; }
  await b.click(p.x, p.y);
  await new Promise((r) => setTimeout(r, 1800));
};

const readRows = async (title) => {
  const r = await b.ev(`(() => {
    const txt = document.body.innerText;
    const i = txt.indexOf(${JSON.stringify(title)});
    if (i < 0) return null;
    const seg = txt.slice(i + ${JSON.stringify(title)}.length, i + 1400);
    const lines = seg.split('\\n').filter(x => x.trim());
    const out = [];
    for (let k = 0; k + 1 < lines.length; k++) {
      if (/^(SH|SZ|HK|US)$/.test(lines[k]) && /^[0-9A-Z]+$/.test(lines[k+1])) {
        out.push({ name: lines[k-1], exch: lines[k], code: lines[k+1], p: lines[k+2] });
      }
    }
    return out;
  })()`);
  return r;
};

for (const [label, title] of [['A股','热门A股'], ['港股','热门港股'], ['美股','热门美股']]) {
  await clickTab(label);
  console.log(label, JSON.stringify(await readRows(title)));
}
await b.shot('.tmp-mk-rn-us.png');
b.ws.close();
b.proc.kill();
process.exit(0);
