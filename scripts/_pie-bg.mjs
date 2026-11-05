// 验证原型 .sf-pie>div 内圈背景色来源
import { spawn } from 'node:child_process';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9426;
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
  const p = document.querySelector('.sf-pie>div');
  if (!p) return 'NO-PIE-INNER';
  const cs = getComputedStyle(p);
  const chain = [];
  let e = p;
  while (e && e !== document.body) {
    chain.push(e.tagName + '.' + (e.className || '') + ' bg=' + getComputedStyle(e).backgroundColor);
    e = e.parentElement;
  }
  return JSON.stringify({
    innerBg: cs.backgroundColor,
    appCard: getComputedStyle(app).getPropertyValue('--card'),
    rootCard: getComputedStyle(document.documentElement).getPropertyValue('--card'),
    theme: app.dataset.theme,
    chain,
  });
})()
`;
const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
console.log(r.result.result.value);
ws.close();
proc.kill();
process.exit(0);
