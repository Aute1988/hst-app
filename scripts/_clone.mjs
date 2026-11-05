// 决定性测试：把 SVG 移出 RN 容器链（挂到 body），看是否变清晰
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--no-sandbox',
    '--remote-debugging-port=9369',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2200));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9369/json/list')).json();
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

// 基础截图 + 测量
async function snap(name, sel) {
  const loc = await send('Runtime.evaluate', {
    expression: `(() => {
      const el = ${sel};
      if (!el) return JSON.stringify(null);
      const r = el.getBoundingClientRect();
      return JSON.stringify({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) });
    })()`,
    returnByValue: true,
  });
  const v = loc.result?.result?.value;
  if (!v || v === 'null') return console.log(name, 'nf');
  const o = JSON.parse(v);
  const full = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(`.tmp-w-${name}.png`, Buffer.from(full.result.data, 'base64'));
  console.log(name, v);
}

await snap('0base', `document.querySelector('[data-testid="route-Landscape"] svg text')`);

// 把整个 SVG 克隆到 body（去掉所有 RN 祖先）
const moved = await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Landscape"]');
    const svg = root.querySelector('svg');
    const cs = getComputedStyle(svg);
    const clone = svg.cloneNode(true);
    clone.id = '__cloned';
    clone.style.cssText = 'position:absolute;left:20px;top:20px;width:' + cs.width + ';height:' + cs.height +
      ';background:#fff;z-index:9999';
    document.body.appendChild(clone);
    return 'ok';
  })()`,
  returnByValue: true,
});
console.log('MOVE', moved.result?.result?.value);
await new Promise((r) => setTimeout(r, 1200));

const cl = await send('Runtime.evaluate', {
  expression: `(() => {
    const t = document.querySelector('#__cloned text');
    if (!t) return JSON.stringify(null);
    const r = t.getBoundingClientRect();
    return JSON.stringify({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) });
  })()`,
  returnByValue: true,
});
console.log('CLONE', cl.result?.result?.value);

console.log('saved');
ws.close();
proc.kill();
process.exit(0);
