// 视觉验证：同一区域内，原生 Text 与 SVG 内容清晰度对比
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--no-sandbox',
    '--remote-debugging-port=9370',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2200));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9370/json/list')).json();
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

const info = await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Landscape"]');
    // 找滚动内容层的宽度 & K 线 SVG 的位置
    let wide = null;
    for (const el of root.querySelectorAll('div')) {
      if (!wide || el.offsetWidth > wide.offsetWidth) wide = el;
    }
    const svg = root.querySelector('svg');
    const sr = svg.getBoundingClientRect();
    // 底部股票列表里的原生 Text（阿里巴巴）
    const native = [...root.querySelectorAll('div')].find(e =>
      e.children.length === 0 && (e.textContent||'').trim() === '阿里巴巴');
    const nr = native ? native.getBoundingClientRect() : null;
    return JSON.stringify({
      contentWidth: wide.offsetWidth,
      svg: { x: Math.round(sr.x), y: Math.round(sr.y), w: Math.round(sr.width), h: Math.round(sr.height) },
      native: nr ? { x: Math.round(nr.x), y: Math.round(nr.y), w: Math.round(nr.width), h: Math.round(nr.height) } : null,
      maxTextureHint: 16384,
    });
  })()`,
  returnByValue: true,
});
console.log('INFO', info.result?.result?.value);

// 放大截取：SVG 区域的一小段（含蜡烛与价格轴）
const o = JSON.parse(info.result.result.value);
const full = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync('.tmp-x-full.png', Buffer.from(full.result.data, 'base64'));

// SVG 区域在屏幕上是一条竖带（旋转后），取其左侧 40px 宽 × 中段 120px 高
const clip = await send('Page.captureScreenshot', {
  format: 'png',
  clip: { x: o.svg.x + 4, y: o.svg.y + o.svg.h / 2 - 60, width: 60, height: 120, scale: 8 },
});
fs.writeFileSync('.tmp-x-svgzone.png', Buffer.from(clip.result.data, 'base64'));

if (o.native) {
  const clip2 = await send('Page.captureScreenshot', {
    format: 'png',
    clip: { x: o.native.x - 6, y: o.native.y - 6, width: o.native.w + 12, height: o.native.h + 12, scale: 8 },
  });
  fs.writeFileSync('.tmp-x-native.png', Buffer.from(clip2.result.data, 'base64'));
}

console.log('saved');
ws.close();
proc.kill();
process.exit(0);
