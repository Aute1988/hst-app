// 诊断横屏页底部「切换标的」文字清晰度
// 用法: node scripts/_ls-list.mjs [url]
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const URL_ = process.argv[2] || 'http://localhost:8082/?route=Landscape';
const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--remote-debugging-port=9401',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9401/json/list')).json();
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
await new Promise((r) => setTimeout(r, 9000));

const info = await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Landscape"]') || document.body;
    const body = document.body.innerText.slice(0, 120);
    const leaves = [...root.querySelectorAll('div')].filter(e => e.children.length === 0 && (e.textContent||'').trim().length > 1);
    const items = leaves.map(e => {
      const r = e.getBoundingClientRect();
      const cs = getComputedStyle(e);
      return {
        t: (e.textContent||'').trim().slice(0,14),
        x: Math.round(r.x), y: Math.round(r.y),
        w: Math.round(r.width), h: Math.round(r.height),
        fs: cs.fontSize, fw: cs.fontWeight, ff: cs.fontFamily.slice(0,40),
        ls: cs.letterSpacing, transform: cs.transform.slice(0,30),
      };
    }).filter(i => i.w > 4 && i.h > 4 && i.y > 0 && i.y < 844);
    return JSON.stringify({ body, items }, null, 1);
  })()`,
  returnByValue: true,
});
console.log(info.result?.result?.value);

const shot = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync('.tmp-ls-diag-list.png', Buffer.from(shot.result.data, 'base64'));

ws.close();
proc.kill();
process.exit(0);
