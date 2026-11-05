/**
 * 在 RN Web 页面点击匹配文本的元素（用 pointer 事件触发 RNW responder），然后测量样式
 * 用法: node scripts/_click-measure.mjs <url> <text>
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const URL_ = process.argv[2];
const TEXT = process.argv[3] || '';
const PORT = 9361;

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--hide-scrollbars',
    `--remote-debugging-port=${PORT}`,
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
const page = targets.find((t) => t.type === 'page');
const ws = new WS(page.webSocketDebuggerUrl);
let id = 0;
const pending = new Map();
function send(method, params = {}) {
  const msgId = ++id;
  ws.send(JSON.stringify({ id: msgId, method, params }));
  return new Promise((resolve) => pending.set(msgId, resolve));
}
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
await new Promise((r) => setTimeout(r, Number(process.env.WAIT_MS || 8000)));

const expr = `(() => {
  const want = ${JSON.stringify(TEXT)};
  const find = () => [...document.querySelectorAll('div')].filter(el => (el.textContent || '').trim() === want);
  let hits = find();
  if (!hits.length) return JSON.stringify({ err: 'not found' });
  let el = hits[hits.length - 1];
  let node = el;
  while (node && node !== document.body) {
    const cs = getComputedStyle(node);
    if (cs.cursor === 'pointer') { el = node; break; }
    node = node.parentElement;
  }
  const r = el.getBoundingClientRect();
  return JSON.stringify({ x: r.x + r.width / 2, y: r.y + r.height / 2, text: (el.textContent || '').trim().slice(0, 30), rect: { x: r.x, y: r.y, w: r.width, h: r.height } });
})()`;

const r1 = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
const info = JSON.parse(r1.result?.result?.value || '{}');
console.log('click target:', JSON.stringify(info));
if (info.x != null) {
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: info.x, y: info.y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: info.x, y: info.y, button: 'left', clickCount: 1, buttons: 1 });
  await new Promise((r2) => setTimeout(r2, 80));
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: info.x, y: info.y, button: 'left', clickCount: 1, buttons: 0 });
}
await new Promise((r) => setTimeout(r, 1200));

const measure = fs.existsSync(process.env.MEASURE_JS || '')
  ? fs.readFileSync(process.env.MEASURE_JS, 'utf8')
  : `(() => {
  const want = ${JSON.stringify(TEXT)};
  const all = [...document.querySelectorAll('div')];
  const hits = all.filter(el => {
    const t = (el.textContent || '').trim();
    return t === want || t.includes('点击取消') && t.includes(want);
  });
  const dump = (el) => {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return { rect: { x:+r.x.toFixed(1), y:+r.y.toFixed(1), w:+r.width.toFixed(1), h:+r.height.toFixed(1) },
      style: { display: cs.display, height: cs.height, width: cs.width, borderRadius: cs.borderRadius, border: cs.border, background: cs.backgroundColor, color: cs.color, boxShadow: cs.boxShadow, alignItems: cs.alignItems, justifyContent: cs.justifyContent, fontSize: cs.fontSize, fontWeight: cs.fontWeight } };
  };
  return JSON.stringify({ n: hits.length, hits: hits.slice(0, 8).map(dump) });
})()`;
const r2 = await send('Runtime.evaluate', { expression: measure, returnByValue: true, awaitPromise: true });
console.log('measure:', r2.result?.result?.value);

const shot = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync(process.env.OUT || '.tmp-shot2.png', Buffer.from(shot.result.data, 'base64'));

ws.close();
proc.kill();
process.exit(0);
