// 视觉验证：底部列表文字 —— 把横向 ScrollView 的 overflow 改成 visible，看是否变清晰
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
    '--remote-debugging-port=9426',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9426/json/list')).json();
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

const shot = async (f) => {
  const s = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(f, Buffer.from(s.result.data, 'base64'));
  console.log('saved', f);
};

await shot('.tmp-sv-base.png');

// 找到底部列表的横向 ScrollView（overflowX auto），把 overflow 改成 visible
const r = await send('Runtime.evaluate', {
  expression: `(() => {
    const all = [...document.querySelectorAll('div')];
    const el = all.find(e => e.children.length === 0 && getComputedStyle(e).fontSize === '13px' && /[一-龥]/.test(e.textContent||''));
    if (!el) return 'nf';
    let p = el, sc = null;
    while (p) { const cs = getComputedStyle(p); if (cs.overflowX === 'auto') { sc = p; break; } p = p.parentElement; }
    if (!sc) return 'noscroller';
    sc.style.overflow = 'visible';
    // 同时去掉 -webkit-overflow-scrolling
    sc.style.webkitOverflowScrolling = 'auto';
    return 'done:' + sc.getBoundingClientRect().width;
  })()`,
  returnByValue: true,
});
console.log('overflow->visible:', r.result?.result?.value);
await new Promise((r2) => setTimeout(r2, 1500));
await shot('.tmp-sv-visible.png');

ws.close();
proc.kill();
process.exit(0);
