// 严格 A/B：同一浏览器内，对比「48 页」与「1 页」时的文字锐度
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--no-sandbox',
    '--remote-debugging-port=9364',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2200));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9364/json/list')).json();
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

async function grab(name) {
  const loc = await send('Runtime.evaluate', {
    expression: `(() => {
      const root = document.querySelector('[data-testid="route-Landscape"]');
      const svg = root.querySelector('svg');
      const t = svg.querySelector('text');
      const r = t.getBoundingClientRect();
      return JSON.stringify({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) });
    })()`,
    returnByValue: true,
  });
  const o = JSON.parse(loc.result.result.value);
  const clip = await send('Page.captureScreenshot', {
    format: 'png',
    clip: { x: o.x - 2, y: o.y - 2, width: o.w + 4, height: o.h + 4, scale: 6 },
  });
  fs.writeFileSync(`.tmp-ab-${name}.png`, Buffer.from(clip.result.data, 'base64'));
  console.log(name, JSON.stringify(o));
}

// A: 原始（48 页）
await grab('A-48pages');

// B: 只留 1 页
await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Landscape"]');
    let wide = null;
    for (const el of root.querySelectorAll('div')) {
      if (!wide || el.offsetWidth > wide.offsetWidth) wide = el;
    }
    [...wide.children].slice(1).forEach(p => p.remove());
    return wide.offsetWidth;
  })()`,
});
await new Promise((r) => setTimeout(r, 1200));
await grab('B-1page');

// C: 移除整个 SVG 文字，用等价的 HTML 文本替代
await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Landscape"]');
    const svg = root.querySelector('svg');
    const t = svg.querySelector('text');
    const r = t.getBoundingClientRect();
    // 去掉 SVG 上所有 text
    svg.querySelectorAll('text').forEach(x => x.remove());
    // 构造一个旋转坐标系内的 HTML 文本
    const host = svg.parentElement;
    const d = document.createElement('div');
    d.style.cssText = 'position:absolute;left:' + (r.x) + 'px;top:' + (r.y - window.scrollY) + 'px;font-size:11px;color:#666;white-space:nowrap;z-index:99';
    d.textContent = '393.96';
    host.appendChild(d);
    return 'ok';
  })()`,
});
await new Promise((r) => setTimeout(r, 1200));
await grab('C-html');

console.log('saved');
ws.close();
proc.kill();
process.exit(0);
