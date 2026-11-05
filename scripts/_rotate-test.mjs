// 决定性测试：去掉整页旋转，看文字是否变清晰
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--no-sandbox',
    '--remote-debugging-port=9376',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2200));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9376/json/list')).json();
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

async function grab(name, sel) {
  const loc = await send('Runtime.evaluate', {
    expression: `(() => {
      const el = ${sel};
      if (!el) return JSON.stringify(null);
      const r = el.getBoundingClientRect();
      return JSON.stringify({ x: r.x, y: r.y, w: r.width, h: r.height });
    })()`,
    returnByValue: true,
  });
  const v = loc.result?.result?.value;
  if (!v || v === 'null') return console.log(name, 'nf');
  const o = JSON.parse(v);
  const clip = await send('Page.captureScreenshot', {
    format: 'png',
    clip: { x: o.x - 2, y: o.y - 2, width: o.w + 4, height: o.h + 4, scale: 1 },
  });
  fs.writeFileSync(`.tmp-r-${name}.png`, Buffer.from(clip.result.data, 'base64'));
  console.log(name, v);
}

const SVG_T = `document.querySelector('[data-testid="route-Landscape"] svg text')`;

await grab('0base', SVG_T);

// T1: 去掉整页的 rotate(90deg)
const t1 = await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Landscape"]');
    let rot = null;
    for (const e of root.querySelectorAll('div')) {
      const t = getComputedStyle(e).transform;
      if (t && t.startsWith('matrix(0')) { rot = e; break; }
    }
    if (!rot) return 'nf';
    rot.dataset.oldT = rot.style.transform || '';
    rot.style.transform = 'none';
    return 'ok';
  })()`,
  returnByValue: true,
});
console.log('T1 noRotate', t1.result?.result?.value);
await new Promise((r) => setTimeout(r, 1500));
await grab('1noRotate', SVG_T);

// T2: 恢复旋转，但把 will-change 去掉（已在 rotContent 上）
await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Landscape"]');
    let rot = null;
    for (const e of root.querySelectorAll('div')) {
      const t = getComputedStyle(e).transform;
      if (t && t.startsWith('matrix(0')) { rot = e; break; }
    }
    if (rot) { rot.style.transform = 'rotate(90deg)'; rot.style.willChange = 'auto'; }
    return 'ok';
  })()`,
});
await new Promise((r) => setTimeout(r, 1500));
await grab('2rotateAgain', SVG_T);

console.log('saved');
ws.close();
proc.kill();
process.exit(0);
