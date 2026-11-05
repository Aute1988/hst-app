// 定点验证（精确测量）：横屏页底部「切换标的」文字模糊根因
// 变体：0 基准 / 1 overflow:hidden / 2 去 -webkit-overflow-scrolling / 3 去整页旋转 / 4 去掉滚动层 transform
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const URL_ = process.argv[2] || 'http://localhost:8083/?route=Landscape';
const OUT = process.argv[3] || '.tmp-ls-prec';
const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--remote-debugging-port=9419',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9419/json/list')).json();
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

/** 精确定位底部列表里第一个 13px 股票名（排除涨跌幅这种纯数字） */
const LOCATE = `(() => {
  const all = [...document.querySelectorAll('div')];
  const el = all.find(e => {
    if (e.children.length) return false;
    const t = (e.textContent||'').trim();
    if (!/[\u4e00-\u9fa5]/.test(t)) return false;
    return getComputedStyle(e).fontSize === '13px';
  });
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return JSON.stringify({ x: r.x, y: r.y, w: r.width, h: r.height, t: el.textContent.trim() });
})()`;

const VARIANTS = [
  ['0-base', '/* noop */'],
  [
    '1-ovHidden',
    `(() => { let n=0; for (const el of document.querySelectorAll('*')) { const cs=getComputedStyle(el); if (cs.overflowX==='auto') { el.style.overflowX='hidden'; n++; } } return n; })()`,
  ],
  [
    '2-noOverscroll',
    `(() => { let n=0; for (const el of document.querySelectorAll('*')) { const cs=getComputedStyle(el); if (cs.webkitOverflowScrolling==='touch') { el.style.webkitOverflowScrolling='auto'; n++; } } return n; })()`,
  ],
  [
    '3-noRotate',
    `(() => { let n=0; for (const el of document.querySelectorAll('*')) { const cs=getComputedStyle(el); if (cs.transform && cs.transform.startsWith('matrix(0, 1')) { el.style.transform='none'; n++; } } return n; })()`,
  ],
  [
    '4-scrollerNoTransform',
    `(() => { let n=0; for (const el of document.querySelectorAll('*')) { const cs=getComputedStyle(el); if (cs.transform==='matrix(1, 0, 0, 1, 0, 0)') { el.style.transform='none'; n++; } } return n; })()`,
  ],
];

const results = [];
for (const [name, expr] of VARIANTS) {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
  await new Promise((r2) => setTimeout(r2, 1200));
  const loc = await send('Runtime.evaluate', {
    expression: LOCATE,
    returnByValue: true,
  });
  const box = loc.result?.result?.value
    ? JSON.parse(loc.result.result.value)
    : null;
  const s = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(`${OUT}-${name}.png`, Buffer.from(s.result.data, 'base64'));
  results.push({ name, applied: r.result?.result?.value, box });
  console.log(name, 'applied=', r.result?.result?.value, 'box=', JSON.stringify(box));
}

fs.writeFileSync(`${OUT}-meta.json`, JSON.stringify(results));
ws.close();
proc.kill();
process.exit(0);
