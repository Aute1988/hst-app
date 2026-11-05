// 决定性测试：只保留 1 个 SVG（删掉其余 47 个）后文字是否变清晰
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--no-sandbox',
    '--remote-debugging-port=9365',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2200));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9365/json/list')).json();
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
      if (!t) return JSON.stringify(null);
      const r = t.getBoundingClientRect();
      return JSON.stringify({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) });
    })()`,
    returnByValue: true,
  });
  const v = loc.result?.result?.value;
  if (!v || v === 'null') {
    console.log(name, 'no text');
    return;
  }
  const o = JSON.parse(v);
  const clip = await send('Page.captureScreenshot', {
    format: 'png',
    clip: { x: o.x - 2, y: o.y - 2, width: o.w + 4, height: o.h + 4, scale: 6 },
  });
  fs.writeFileSync(`.tmp-c-${name}.png`, Buffer.from(clip.result.data, 'base64'));
  console.log(name, v);
}

await grab('baseline');

// 删掉所有其它 SVG（只留第一个）
const del = await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Landscape"]');
    const svgs = [...root.querySelectorAll('svg')];
    svgs.slice(1).forEach(s => s.remove());
    return JSON.stringify({ removed: svgs.length - 1 });
  })()`,
  returnByValue: true,
});
console.log('DEL', del.result?.result?.value);
await new Promise((r) => setTimeout(r, 1500));
await grab('only1svg');

// 再把 SVG 的所有 text 换成 HTML 文本
await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Landscape"]');
    const svg = root.querySelector('svg');
    const t = svg.querySelector('text');
    const r = t.getBoundingClientRect();
    const host = svg.parentElement;
    const hr = host.getBoundingClientRect();
    svg.querySelectorAll('text').forEach(x => x.remove());
    const d = document.createElement('div');
    // SVG 在未旋转坐标系里的位置：文本 x=plotW+6, y=gy+3.5
    d.style.cssText = 'position:absolute;z-index:99;color:#666;font-size:11px;white-space:nowrap';
    d.textContent = '393.96';
    // 放到 SVG 的右轴位置（未旋转坐标）
    d.style.left = (svg.getBoundingClientRect().width - 50) + 'px';
    d.style.top = '10px';
    host.appendChild(d);
    return 'ok';
  })()`,
});
await new Promise((r) => setTimeout(r, 1200));
const full = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync('.tmp-c-html.png', Buffer.from(full.result.data, 'base64'));

console.log('saved');
ws.close();
proc.kill();
process.exit(0);
