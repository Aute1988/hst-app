// 在真实应用内对比：SVG text vs HTML div text（同样位置、同色）
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--no-sandbox',
    '--remote-debugging-port=9366',
    '--window-size=390,844',
    'about:blank',
  ],
    { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2200));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9366/json/list')).json();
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
    const svg = root.querySelector('svg');
    const t = svg.querySelector('text');
    const cs = getComputedStyle(t);
    const svgcs = getComputedStyle(svg);
    const r = t.getBoundingClientRect();
    // 找所有覆盖在该点上的元素（可能是半透明遮罩）
    const stack = document.elementsFromPoint(r.x + r.width/2, r.y + r.height/2).map(e => {
      const c = getComputedStyle(e);
      return { tag: e.tagName, cls: (e.className||'').toString().slice(0,50), bg: c.backgroundColor, op: c.opacity, blend: c.mixBlendMode, filter: c.filter };
    });
    return JSON.stringify({
      textFill: cs.fill, fontSize: cs.fontSize,
      svgOpacity: svgcs.opacity, svgFilter: svgcs.filter, svgTransform: svgcs.transform,
      stack,
    }, null, 1);
  })()`,
  returnByValue: true,
});
console.log(info.result?.result?.value);

console.log('saved');
ws.close();
proc.kill();
process.exit(0);
