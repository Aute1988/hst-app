// 终极对比：同一位置同时放 SVG text 与 原生 div text，逐一截图测量
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--no-sandbox',
    '--remote-debugging-port=9377',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2200));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9377/json/list')).json();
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
await send('Page.navigate', { url: 'http://localhost:8082/?route=Landscape' });
await new Promise((r) => setTimeout(r, 7000));

// 1) SVG 文字本体
const loc = await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Landscape"]');
    const svg = root.querySelector('svg');
    const t = svg.querySelector('text');
    const r = t.getBoundingClientRect();
    return JSON.stringify({ x: r.x, y: r.y, w: r.width, h: r.height });
  })()`,
  returnByValue: true,
});
const o = JSON.parse(loc.result.result.value);
console.log('SVG box', JSON.stringify(o));

const clip = await send('Page.captureScreenshot', {
  format: 'png',
  clip: { x: o.x - 3, y: o.y - 3, width: o.w + 6, height: o.h + 6, scale: 1 },
});
fs.writeFileSync('.tmp-t-svg.png', Buffer.from(clip.result.data, 'base64'));

// 2) 在**同一位置**注入原生 div 文本（相同 font-size / color / family）
const inj = await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Landscape"]');
    const svg = root.querySelector('svg');
    const t = svg.querySelector('text');
    const cs = getComputedStyle(t);
    const host = svg.parentElement;
    const x = parseFloat(t.getAttribute('x'));
    const y = parseFloat(t.getAttribute('y'));
    const d = document.createElement('div');
    d.id = '__probe';
    d.style.cssText =
      'position:absolute;z-index:9999;left:' + x + 'px;top:' + (y - 8) + 'px;' +
      'font-size:' + cs.fontSize + ';font-family:' + cs.fontFamily + ';' +
      'color:' + cs.fill + ';line-height:1;white-space:nowrap';
    d.textContent = t.textContent;
    host.appendChild(d);
    return 'ok';
  })()`,
  returnByValue: true,
});
console.log('INJ', inj.result?.result?.value);
await new Promise((r) => setTimeout(r, 1200));

const ploc = await send('Runtime.evaluate', {
  expression: `(() => {
    const d = document.getElementById('__probe');
    const r = d.getBoundingClientRect();
    return JSON.stringify({ x: r.x, y: r.y, w: r.width, h: r.height });
  })()`,
  returnByValue: true,
});
const p = JSON.parse(ploc.result.result.value);
console.log('PROBE box', JSON.stringify(p));
const clip2 = await send('Page.captureScreenshot', {
  format: 'png',
  clip: { x: p.x - 3, y: p.y - 3, width: p.w + 6, height: p.h + 6, scale: 1 },
});
fs.writeFileSync('.tmp-t-native.png', Buffer.from(clip2.result.data, 'base64'));

console.log('saved');
ws.close();
proc.kill();
process.exit(0);
