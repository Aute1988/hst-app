// 决定性验证：fontWeight 变体（400/500/600/700）对列表文字锐度的影响
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const URL_ = process.argv[2] || 'http://localhost:8083/?route=Landscape';
const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--remote-debugging-port=9427',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9427/json/list')).json();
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
await send('Page.navigate', { url: URL_ });
await new Promise((r) => setTimeout(r, 10000));

const MARK = `(() => {
  const all = [...document.querySelectorAll('div')];
  const el = all.find(e => {
    if (e.children.length) return false;
    const t = (e.textContent||'').trim();
    if (t.length < 2 || t.length > 8) return false;
    if (!/[一-龥]/.test(t)) return false;
    if (getComputedStyle(e).fontSize !== '13px') return false;
    const r = e.getBoundingClientRect();
    return r.width > 4 && r.height > 4;
  });
  if (!el) return null;
  el.setAttribute('data-probe','1');
  const r = el.getBoundingClientRect();
  return JSON.stringify({ x: r.x, y: r.y, w: r.width, h: r.height, t: el.textContent.trim() });
})()`;

const VARIANTS = ['400', '500', '600', '700'];

for (const fw of VARIANTS) {
  await send('Page.navigate', { url: URL_ + '&_=' + Date.now() });
  await new Promise((r) => setTimeout(r, 9000));
  const box = await send('Runtime.evaluate', { expression: MARK, returnByValue: true });
  const applied = await send('Runtime.evaluate', {
    expression: `(() => { let n=0; for (const el of document.querySelectorAll('[data-probe]')) { el.style.fontWeight='${fw}'; n++; } return n; })()`,
    returnByValue: true,
  });
  await new Promise((r2) => setTimeout(r2, 1300));
  const s = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(`.tmp-fw-${fw}.png`, Buffer.from(s.result.data, 'base64'));
  console.log('fw', fw, 'applied=', applied.result?.result?.value, 'box=', box.result?.result?.value);
}

ws.close();
proc.kill();
process.exit(0);
