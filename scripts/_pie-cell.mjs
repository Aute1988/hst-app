// 深挖原型 .sf-st cell 的高度构成（找那 4px）
import { spawn } from 'node:child_process';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9427;
const proc = spawn(
  chrome,
  ['--headless=new','--disable-gpu','--no-sandbox','--remote-debugging-port=' + PORT,'--window-size=390,844','about:blank'],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2500));
const { default: WS } = await import('ws');
const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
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
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
});
await new Promise((r) => ws.on('open', r));
await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.navigate', { url: 'http://localhost:9455/20261102.html' });
await new Promise((r) => setTimeout(r, 4500));

const expr = `
(() => {
  const app = document.getElementById('app');
  app.dataset.theme = 'dark';
  openDetail('00700');
  const st = document.querySelector('.sf-st');
  const cell = st.children[0];
  const cs = getComputedStyle(cell);
  const small = cell.children[0];
  const b = cell.children[1];
  const bs = getComputedStyle(b);
  const ss = getComputedStyle(small);
  const bb = b.getBoundingClientRect();
  const sb = small.getBoundingClientRect();
  const cb = cell.getBoundingClientRect();
  return JSON.stringify({
    cell: { h: Math.round(cb.height), offsetH: cell.offsetHeight, clientH: cell.clientHeight, scrollH: cell.scrollHeight, disp: cs.display, lh: cs.lineHeight, fs: cs.fontSize },
    small: { h: Math.round(sb.height), y: Math.round(sb.top), disp: ss.display, fs: ss.fontSize, lh: ss.lineHeight, mb: ss.marginBottom },
    b: { h: Math.round(bb.height), y: Math.round(bb.top), disp: bs.display, fs: bs.fontSize, lh: bs.lineHeight, verticalAlign: bs.verticalAlign },
    gapAfterSmall: Math.round(bb.top - sb.bottom),
    tailAfterB: Math.round(cb.bottom - bb.bottom),
    html: cell.innerHTML,
    childNodes: [...cell.childNodes].map((n) => n.nodeType === 3 ? 'TEXT:' + JSON.stringify(n.textContent) : n.nodeName),
  });
})()
`;
const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
console.log(r.result.result.value);
ws.close();
proc.kill();
process.exit(0);
