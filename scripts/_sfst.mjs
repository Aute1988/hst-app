// 精测原型 .sf-st 内部结构
import { spawn } from 'node:child_process';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9423;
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
await send('Runtime.evaluate', { expression: `document.getElementById('app').dataset.theme='dark'; openDetail('00700');` });
await new Promise((r) => setTimeout(r, 2500));

const expr = `
(() => {
  const st = document.querySelector('.sf-st');
  if (!st) return 'NO-SF-ST';
  const cs = getComputedStyle(st);
  const cell = st.children[0];
  const chain = [];
  let e = cell;
  while (e && e !== st) {
    const b = e.getBoundingClientRect();
    const s = getComputedStyle(e);
    chain.push({
      tag: e.tagName,
      cls: e.className,
      h: Math.round(b.height),
      y: Math.round(b.top),
      disp: s.display,
      lh: s.lineHeight,
      fs: s.fontSize,
      pad: s.padding,
      mar: s.margin,
    });
    e = e.firstElementChild;
  }
  // 也看 cell 的兄弟是否被拉伸
  const rows = [...st.children].map((c) => {
    const b = c.getBoundingClientRect();
    return { y: Math.round(b.top), h: Math.round(b.height) };
  });
  return JSON.stringify({ stH: Math.round(st.getBoundingClientRect().height), rows, chain });
})()
`;
const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
console.log(JSON.stringify(r).slice(0, 1200));
ws.close();
proc.kill();
process.exit(0);
