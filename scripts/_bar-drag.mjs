// 定点验证：市场页指数区滚动条滑块拖动（精确定位到指数区下方的滑块）
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--no-sandbox',
    '--remote-debugging-port=9385',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2200));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9385/json/list')).json();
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
  // 滑块：位于卡片区域下方、高 4px 的绝对定位元素
  const thumbs = [...root.querySelectorAll('div')].filter(e => {
    const r = e.getBoundingClientRect();
    const cs = getComputedStyle(e);
    return cs.position === 'absolute' && r.height >= 3 && r.height <= 6 &&
      r.width > 30 && r.width < 390 && r.top > cr.bottom - 5 && r.top < cr.bottom + 40 &&
      cs.backgroundColor !== 'rgba(0, 0, 0, 0)';
  });
  if (!thumbs.length) return JSON.stringify({ err: 'nf-thumb', cardBottom: Math.round(cr.bottom) });
  const t = thumbs[0];
  const tr = t.getBoundingClientRect();
  // 找滚动容器
  let sc = null, p = card;
  for (let i = 0; i < 8 && p; i++) { if (p.scrollWidth > p.clientWidth + 50) { sc = p; break; } p = p.parentElement; }
  return JSON.stringify({
    thumb: { x: Math.round(tr.x), y: Math.round(tr.y), w: Math.round(tr.width), h: Math.round(tr.height) },
    scrollLeft: sc ? sc.scrollLeft : null,
    maxScroll: sc ? sc.scrollWidth - sc.clientWidth : null,
  });
})()`;

const before = await send('Runtime.evaluate', { expression: find, returnByValue: true });
console.log('BEFORE', before.result?.result?.value);
const o = JSON.parse(before.result.result.value);
if (o.err) { console.log('ERR', o.err); process.exit(0); }

const bx = o.thumb.x + o.thumb.w / 2;
const by = o.thumb.y + o.thumb.h / 2;
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: bx, y: by, button: 'left', buttons: 1, clickCount: 1 });
await new Promise((r) => setTimeout(r, 80));
for (let i = 1; i <= 12; i++) {
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: bx + i * 8, y: by, button: 'left', buttons: 1 });
  await new Promise((r) => setTimeout(r, 25));
}
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: bx + 96, y: by, button: 'left', buttons: 0, clickCount: 1 });
await new Promise((r) => setTimeout(r, 700));

const after = await send('Runtime.evaluate', { expression: find, returnByValue: true });
console.log('AFTER ', after.result?.result?.value);

console.log('saved');
ws.close();
proc.kill();
process.exit(0);
