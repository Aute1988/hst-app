// 定点验证：横屏页底部「切换标的」文字模糊的根因 A/B
// 变体：0 基准 / 1 去 -webkit-overflow-scrolling / 2 overflow:hidden / 3 去 ScrollView 包装 / 4 提字号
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
    '--remote-debugging-port=9418',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9418/json/list')).json();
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

/** 找出底部列表（13px/600，横向 ScrollView 内） */
const find = async () => {
  const r = await send('Runtime.evaluate', {
    expression: `(() => {
      const all = [...document.querySelectorAll('div')];
      const el = all.find(e => e.children.length === 0 && getComputedStyle(e).fontSize === '13px' && (e.textContent||'').trim().length >= 3);
      if (!el) return 'nf';
      const rc = el.getBoundingClientRect();
      // 找到横向 ScrollView（overflow auto hidden）
      let p = el, sc = null;
      while (p) {
        const cs = getComputedStyle(p);
        if (cs.overflowX === 'auto') { sc = p; break; }
        p = p.parentElement;
      }
      return JSON.stringify({
        rect: { x: rc.x, y: rc.y, w: rc.width, h: rc.height },
        txt: el.textContent.trim(),
        scrollerFound: !!sc,
        scrollerCls: sc ? (sc.className||'').toString().slice(0,50) : null,
        overflowScrolling: sc ? getComputedStyle(sc).webkitOverflowScrolling : null,
      });
    })()`,
    returnByValue: true,
  });
  return JSON.parse(r.result?.result?.value);
};

const info = await find();
console.log('target:', JSON.stringify(info));

const VARIANTS = [
  ['0-base', `/* noop */`],
  [
    '1-noOverscroll',
    `(() => {
      let n = 0;
      for (const el of document.querySelectorAll('*')) {
        const cs = getComputedStyle(el);
        if (cs.webkitOverflowScrolling === 'touch') { el.style.webkitOverflowScrolling = 'auto'; n++; }
      }
      return n;
    })()`,
  ],
  [
    '2-overflowHidden',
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
    '3-bigFont',
    `(() => {
      let n = 0;
      for (const el of document.querySelectorAll('*')) {
        if (el.children.length === 0 && getComputedStyle(el).fontSize === '13px') {
          el.style.fontSize = '16px'; n++;
        }
      }
      return n;
    })()`,
  ],
];

for (const [name, expr] of VARIANTS) {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
  console.log(name, '=>', r.result?.result?.value);
  await new Promise((r2) => setTimeout(r2, 1200));
  const s = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(`.tmp-ls-v-${name}.png`, Buffer.from(s.result.data, 'base64'));
}

ws.close();
proc.kill();
process.exit(0);
