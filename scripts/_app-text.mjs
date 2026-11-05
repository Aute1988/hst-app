// 精确定位应用内横屏 K 线文字并截图对比
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--no-sandbox',
    '--remote-debugging-port=9363',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2200));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9363/json/list')).json();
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
await send('Page.navigate', {
  url: 'http://localhost:8082/?route=Landscape',
});
await new Promise((r) => setTimeout(r, 7000));

const loc = await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Landscape"]');
    const svg = root.querySelector('svg');
    const t = svg.querySelector('text');
    const r = t.getBoundingClientRect();
    return JSON.stringify({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), txt: t.textContent });
  })()`,
  returnByValue: true,
});
console.log('LOC', loc.result?.result?.value);

const o = JSON.parse(loc.result.result.value);
const clip = await send('Page.captureScreenshot', {
  format: 'png',
  clip: { x: o.x - 4, y: o.y - 4, width: o.w + 8, height: o.h + 8, scale: 8 },
});
fs.writeFileSync('.tmp-app-text.png', Buffer.from(clip.result.data, 'base64'));

const full = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync('.tmp-app-full.png', Buffer.from(full.result.data, 'base64'));

console.log('saved');
ws.close();
proc.kill();
process.exit(0);
