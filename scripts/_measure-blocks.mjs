import { spawn } from 'node:child_process';

const BASE = 'http://localhost:8977';
const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const proc = spawn(chrome, [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  '--remote-debugging-port=9377', '--window-size=390,844', 'about:blank',
]);
await new Promise((r) => setTimeout(r, 2500));
const targets = await (await fetch('http://127.0.0.1:9377/json/list')).json();
const page = targets.find((t) => t.type === 'page');
const { default: WS } = await import('ws');
const ws = new WS(page.webSocketDebuggerUrl);
let id = 0;
const pending = new Map();
function send(m, p = {}) {
  const i = ++id;
  ws.send(JSON.stringify({ id: i, method: m, params: p }));
  return new Promise((r) => pending.set(i, r));
}
ws.on('message', (raw) => {
  const m = JSON.parse(raw.toString());
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
});
await new Promise((r) => ws.on('open', r));
await send('Page.enable');
await send('Runtime.enable');

await send('Page.navigate', { url: `${BASE}/${encodeURI('组件/市场/05_A股·A股.html')}` });
await new Promise((r) => setTimeout(r, 2000));

const EXPR = `
const R = (sel) => {
  const el = document.querySelector(sel);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  return { x:+r.x.toFixed(2), w:+r.width.toFixed(2),
           ml:cs.marginLeft, mr:cs.marginRight, pl:cs.paddingLeft, pr:cs.paddingRight,
           bw:cs.borderLeftWidth, br:cs.borderRightWidth, box:cs.boxSizing };
};
return JSON.stringify({
  app: R('#app'),
  gphone: R('.g-phone'),
  scroll: R('.scroll'),
  blk: R('.blk'),
  grid: R('.grid'),
  gi: R('.gi'),
  icards: R('.icards'),
  icard: R('.icard'),
  dots: R('.dots'),
  secH: R('.sec-h'),
  fhero: R('.fhero'),
  fcard: R('.fcard'),
  seg: R('.seg'),
  fbody: R('.fbody'),
  sheet: R('.sheet'),
}, null, 1);
`;
const r = await send('Runtime.evaluate', { expression: `(() => { ${EXPR} })()`, returnByValue: true });
console.log(r.result?.result?.value ?? JSON.stringify(r.result));
ws.close();
proc.kill();
process.exit(0);
