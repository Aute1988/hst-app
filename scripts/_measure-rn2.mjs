// 閲忔祴 RN Web 椤甸潰鐨?DOM 鍑犱綍 / 璁＄畻鏍峰紡锛堣〃杈惧紡浠庢枃浠惰锛岄伩鍏?shell 杞箟锛?// 鐢ㄦ硶: node scripts/_measure-rn2.mjs <RouteName> <exprFile> [theme] [url]
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const ROUTE = process.argv[2];
const EXPR = fs.readFileSync(process.argv[3], 'utf8');
const THEME = process.argv[4] ?? 'white';
const URL_ = process.argv[5] ?? 'http://localhost:8081';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--hide-scrollbars',
    '--remote-debugging-port=9353',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9353/json/list')).json();
const page = targets.find((t) => t.type === 'page');
const ws = new WS(page.webSocketDebuggerUrl);
let id = 0;
const pending = new Map();
function send(method, params = {}) {
  const msgId = ++id;
  ws.send(JSON.stringify({ id: msgId, method, params }));
  return new Promise((resolve) => pending.set(msgId, resolve));
}
ws.on('message', (raw) => {
  const m = JSON.parse(raw.toString());
  if (m.id && pending.has(m.id)) {
    pending.get(m.id)(m);
    pending.delete(m.id);
  }
});
await new Promise((r) => ws.on('open', r));
await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', {
  width: 390,
  height: 844,
  deviceScaleFactor: 2,
  mobile: true,
});

await send('Page.navigate', { url: `${URL_}/` });
await new Promise((r) => setTimeout(r, 3500));
await send('Page.navigate', {
  url: `${URL_}/?audit=1&route=${encodeURIComponent(ROUTE)}`,
});
await new Promise((r) => setTimeout(r, 9000));

const res = await send('Runtime.evaluate', {
  expression: `(() => {
  try {
    const cur = JSON.parse(localStorage.getItem('hst.app') || '{}');
    const state = cur.state || {};
    state.user = { ...(state.user||{}), logged:true, phone:'13800138000' };
    state.account = { ...(state.account||{}), opened:true };
    localStorage.setItem('hst.app', JSON.stringify({ state, version: cur.version||0 }));
    localStorage.setItem('hst.theme', JSON.stringify({ name:${JSON.stringify(THEME)}, riseFall:'redUp', fontSizeLevel:'normal' }));
  } catch(e) {}
  const root = document.querySelector('[data-testid="route-${ROUTE}"]');
  if (!root) return 'ERR: no root';
  const scs = [...root.querySelectorAll('*')].filter(e => getComputedStyle(e).overflowY === 'auto');
  const sc = scs[scs.length-1] || root;
  const rr = sc.getBoundingClientRect();
  const M = (el, props) => {
    if (!el) return null;
    const cs = getComputedStyle(el);
    const o = {};
    for (const p of props) o[p] = cs[p];
    const r = el.getBoundingClientRect();
    o._rect = { x:+(r.x-rr.x).toFixed(2), y:+(r.y-rr.y).toFixed(2), w:+r.width.toFixed(2), h:+r.height.toFixed(2) };
    return o;
  };
  const out = {};
  ${EXPR}
  return JSON.stringify(out, null, 1);
})()`,
  returnByValue: true,
});
const v = res.result?.result?.value;
const OUT = process.argv[6];
if (OUT) {
  fs.writeFileSync(OUT, typeof v === 'string' ? v : JSON.stringify(res.result, null, 1), 'utf8');
  console.log('written ' + OUT);
} else {
  console.log(typeof v === 'string' ? v : JSON.stringify(res.result, null, 1));
}
ws.close();
proc.kill();
process.exit(0);

