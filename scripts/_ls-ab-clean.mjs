// 定点验证（干净 A/B）：每个变体重新加载页面，只改一个因素
// 变体：0 基准 / 1 去 ScalePressable 的 scale(1) 包装 / 2 去整页旋转 / 3 去横向 ScrollView overflow
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const URL_ = process.argv[2] || 'http://localhost:8083/?route=Landscape';
const OUT = process.argv[3] || '.tmp-lsx';
const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--remote-debugging-port=9420',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9420/json/list')).json();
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

const VARIANTS = [
  ['0-base', '/* noop */'],
  [
    '1-noScaleWrapper',
    `(() => {
      let n = 0;
      for (const el of document.querySelectorAll('*')) {
        const cs = getComputedStyle(el);
        if (cs.transform === 'matrix(1, 0, 0, 1, 0, 0)') { el.style.transform = 'none'; n++; }
      }
      return n;
    })()`,
  ],
  [
    '2-noRotate',
    `(() => {
      let n = 0;
      for (const el of document.querySelectorAll('*')) {
        const cs = getComputedStyle(el);
        if (cs.transform && cs.transform.startsWith('matrix(0, 1')) { el.style.transform = 'none'; n++; }
      }
      return n;
    })()`,
  ],
  [
    '3-noScrollOverflow',
    `(() => {
      let n = 0;
      for (const el of document.querySelectorAll('*')) {
        const cs = getComputedStyle(el);
        if (cs.overflowX === 'auto') { el.style.overflowX = 'hidden'; n++; }
      }
      return n;
    })()`,
  ],
  [
    '4-noScaleNoRotate',
    `(() => {
      let n = 0;
      for (const el of document.querySelectorAll('*')) {
        const cs = getComputedStyle(el);
        if (cs.transform === 'matrix(1, 0, 0, 1, 0, 0)' || (cs.transform && cs.transform.startsWith('matrix(0, 1'))) {
          el.style.transform = 'none'; n++;
        }
      }
      return n;
    })()`,
  ],
];

/** 精确定位底部列表第一个 13px 中文股票名 */
const LOCATE = `(() => {
  const all = [...document.querySelectorAll('div')];
  const el = all.find(e => {
    if (e.children.length) return false;
    const t = (e.textContent||'').trim();
    if (!/[一-龥]/.test(t)) return false;
    return getComputedStyle(e).fontSize === '13px';
  });
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return JSON.stringify({ x: r.x, y: r.y, w: r.width, h: r.height, t: el.textContent.trim() });
})()`;

for (const [name, expr] of VARIANTS) {
  await send('Page.navigate', { url: URL_ + '&_=' + Date.now() });
  await new Promise((r) => setTimeout(r, 9000));
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
  await new Promise((r2) => setTimeout(r2, 1200));
  const loc = await send('Runtime.evaluate({ expression: LOCATE, returnByValue: true })');
  const box = loc.result?.result?.value ? JSON.parse(loc.result.result.value) : null;
  const s = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(`${OUT}-${name}.png`, Buffer.from(s.result.data, 'base64'));
  console.log(name, 'applied=', r.result?.result?.value, 'box=', JSON.stringify(box));
}

ws.close();
proc.kill();
process.exit(0);
