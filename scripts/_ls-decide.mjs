// 决定性定点验证：横屏页底部「切换标的」文字模糊根因
// 所有变体在同一页面依次应用，每个变体单独截图，最后按元素真实包围盒测锐度
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const URL_ = process.argv[2] || 'http://localhost:8083/?route=Landscape';
const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--remote-debugging-port=9422',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9422/json/list')).json();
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
await send('Page.navigate', { url: URL_ });
await new Promise((r) => setTimeout(r, 10000));

/** 标记目标元素并返回它的包围盒（CSS px） */
const MARK = `(() => {
  const all = [...document.querySelectorAll('div')];
  const el = all.find(e => {
    if (e.children.length) return false;
    const t = (e.textContent||'').trim();
    if (t.length < 2 || t.length > 8) return false;
    if (!/[一-龥]/.test(t)) return false;
    const cs = getComputedStyle(e);
    if (cs.fontSize !== '13px') return false;
    const r = e.getBoundingClientRect();
    return r.width > 4 && r.height > 4;
  });
  if (!el) return null;
  el.setAttribute('data-probe', '1');
  const r = el.getBoundingClientRect();
  return JSON.stringify({ x: r.x, y: r.y, w: r.width, h: r.height, t: el.textContent.trim() });
})()`;

const VARIANTS = [
  ['0-base', '/* noop */'],
  [
    '1-font16',
    `(() => { let n=0; for (const el of document.querySelectorAll('[data-probe]')) { el.style.fontSize='16px'; n++; } return n; })()`,
  ],
  [
    '2-font16-antialiased',
    `(() => { let n=0; for (const el of document.querySelectorAll('[data-probe]')) { el.style.fontSize='16px'; el.style.webkitFontSmoothing='antialiased'; el.style.textRendering='geometricPrecision'; n++; } return n; })()`,
  ],
  [
    '3-unwrapScroller',
    `(() => {
      // 把目标元素移到滚动层外面（body 直属），去掉 overflow:auto 祖先的影响
      const el = document.querySelector('[data-probe]');
      if (!el) return 'nf';
      const r = el.getBoundingClientRect();
      const host = document.createElement('div');
      host.style.cssText = 'position:absolute;left:'+(r.x+3)+'px;top:'+(r.y+3)+'px;background:#fff;z-index:9999;';
      const c = el.cloneNode(true);
      c.style.fontSize='13px';
      host.appendChild(c);
      document.body.appendChild(host);
      return 'ok';
    })()`,
  ],
  [
    '4-noRotate',
    `(() => { let n=0; for (const el of document.querySelectorAll('*')) { const cs=getComputedStyle(el); if (cs.transform && cs.transform.startsWith('matrix(0, 1')) { el.style.transform='none'; n++; } } return n; })()`,
  ],
];

for (const [name, expr] of VARIANTS) {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
  await new Promise((r2) => setTimeout(r2, 1300));
  const box = await send('Runtime.evaluate', { expression: MARK, returnByValue: true });
  const s = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(`.tmp-d-${name}.png`, Buffer.from(s.result.data, 'base64'));
  fs.writeFileSync(`.tmp-d-${name}.box`, String(box.result?.result?.value));
  console.log(name, 'applied=', r.result?.result?.value, 'box=', box.result?.result?.value);
}

ws.close();
proc.kill();
process.exit(0);
