// 定点验证：按住指数卡（上证指数）横向拖动
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--no-sandbox',
    '--remote-debugging-port=9386',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2200));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9386/json/list')).json();
const page = targets.find((t) => t.type === 'page');
const ws = new WS(page.webSocketDebuggerUrl);
let id = 0;
const pending = new Map();
const send = (method, params = {}) => {
  const msgId = ++id;
  ws.send(JSON.stringify({ id: msgId, method, params }));
  return new Promise((resolve) => pending.set(msgId, resolve));
};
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
await send('Page.navigate', { url: 'http://localhost:8082/?route=Market' });
await new Promise((r) => setTimeout(r, 7000));

const find = `(() => {
  const root = document.querySelector('[data-testid="route-Market"]') || document.body;
  const card = [...root.querySelectorAll('div')].find(e => {
    const t = (e.textContent||'');
    const r = e.getBoundingClientRect();
    return t.includes('上证指数') && e.children.length <= 3 && r.width > 80 && r.width < 200 && r.height > 60;
  });
  if (!card) return JSON.stringify({ err: 'nf-card' });
  const cr = card.getBoundingClientRect();
  let sc = null, p = card;
  for (let i = 0; i < 8 && p; i++) { if (p.scrollWidth > p.clientWidth + 50) { sc = p; break; } p = p.parentElement; }
  return JSON.stringify({
    card: { x: Math.round(cr.x), y: Math.round(cr.y), w: Math.round(cr.width), h: Math.round(cr.height) },
    scrollLeft: sc ? sc.scrollLeft : null,
    maxScroll: sc ? sc.scrollWidth - sc.clientWidth : null,
  });
})()`;

const before = await send('Runtime.evaluate', { expression: find, returnByValue: true });
console.log('BEFORE', before.result?.result?.value);
const o = JSON.parse(before.result.result.value);
if (o.err) { console.log('ERR', o.err); process.exit(0); }

// 从卡片「上证指数」文字处按下并向左拖
const tx = o.card.x + 20;
const ty = o.card.y + 12;
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: tx, y: ty, button: 'left', buttons: 1, clickCount: 1 });
await new Promise((r) => setTimeout(r, 80));
for (let i = 1; i <= 14; i++) {
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: tx - i * 10, y: ty, button: 'left', buttons: 1 });
  await new Promise((r) => setTimeout(r, 25));
}
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: tx - 140, y: ty, button: 'left', buttons: 0, clickCount: 1 });
await new Promise((r) => setTimeout(r, 700));

const after = await send('Runtime.evaluate', { expression: find, returnByValue: true });
console.log('AFTER ', after.result?.result?.value);

const shot = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync('.tmp-market-drag.png', Buffer.from(shot.result.data, 'base64'));
console.log('saved');
ws.close();
proc.kill();
process.exit(0);
