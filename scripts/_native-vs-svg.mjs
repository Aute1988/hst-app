// 在应用内同时截取：SVG 文字 与 原生 Text 文字（同一旋转容器内），同倍率
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const dsf = Number(process.argv[2] || 2);

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--no-sandbox',
    '--remote-debugging-port=9367',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2200));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9367/json/list')).json();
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
  deviceScaleFactor: dsf,
  mobile: true,
});
await send('Page.navigate', { url: 'http://localhost:8082/?route=Landscape' });
await new Promise((r) => setTimeout(r, 7000));

const loc = await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Landscape"]');
    const svg = root.querySelector('svg');
    const t = svg.querySelector('text');
    const r = t.getBoundingClientRect();
    // 原生 Text（顶部股票名）—— 找 div 里只有文本且是「阿里巴巴」
    const native = [...root.querySelectorAll('div')].find(e =>
      e.children.length === 0 && (e.textContent||'').trim() === '阿里巴巴');
    const nr = native ? native.getBoundingClientRect() : null;
    return JSON.stringify({
      svgText: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      nativeText: nr ? { x: Math.round(nr.x), y: Math.round(nr.y), w: Math.round(nr.width), h: Math.round(nr.height) } : null,
    });
  })()`,
  returnByValue: true,
});
const info = JSON.parse(loc.result.result.value);
console.log(JSON.stringify(info));

async function clip(box, name, scale) {
  const r = await send('Page.captureScreenshot', {
    format: 'png',
    clip: { x: box.x, y: box.y, width: box.w, height: box.h, scale },
  });
  fs.writeFileSync(name, Buffer.from(r.result.data, 'base64'));
}

await clip(info.svgText, `.tmp-n-svgtext.png`, 4);
if (info.nativeText) await clip(info.nativeText, `.tmp-n-nativetext.png`, 4);

console.log('saved');
ws.close();
proc.kill();
process.exit(0);
