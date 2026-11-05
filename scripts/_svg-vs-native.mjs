// 测量：应用内 SVG text vs 原生 Text（同一旋转层内，相同字号）
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--no-sandbox',
    '--remote-debugging-port=9375',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2200));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9375/json/list')).json();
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

// 找出所有候选文字元素及其坐标
const scan = await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Landscape"]');
    const out = { svg: [], native: [] };
    // SVG text
    const svg = root.querySelector('svg');
    [...svg.querySelectorAll('text')].slice(0, 4).forEach((t, i) => {
      const r = t.getBoundingClientRect();
      out.svg.push({ i, txt: t.textContent, fs: getComputedStyle(t).fontSize,
        x: r.x, y: r.y, w: r.width, h: r.height });
    });
    // 原生 Text（div 单文本节点）
    [...root.querySelectorAll('div')].forEach((d) => {
      if (d.children.length) return;
      const t = (d.textContent||'').trim();
      if (!t) return;
      const cs = getComputedStyle(d);
      const fs = parseFloat(cs.fontSize);
      if (fs < 10 || fs > 12.5) return;
      const r = d.getBoundingClientRect();
      if (r.width < 3 || r.height < 3) return;
      out.native.push({ txt: t.slice(0,14), fs: cs.fontSize, x: r.x, y: r.y, w: r.width, h: r.height });
    });
    out.native = out.native.slice(0, 6);
    return JSON.stringify(out, null, 1);
  })()`,
  returnByValue: true,
});
console.log(scan.result?.result?.value);

const o = JSON.parse(scan.result.result.value);

async function clipAt(name, b) {
  const clip = await send('Page.captureScreenshot', {
    format: 'png',
    clip: { x: b.x - 2, y: b.y - 2, width: b.w + 4, height: b.h + 4, scale: 1 },
  });
  fs.writeFileSync(`.tmp-m-${name}.png`, Buffer.from(clip.result.data, 'base64'));
}

if (o.svg[0]) await clipAt('svg0', o.svg[0]);
o.native.slice(0, 3).forEach((n, i) => clipAt(`native${i}`, n));

console.log('saved');
ws.close();
proc.kill();
process.exit(0);
