/**
 * 在 RN Web 页面上查找含指定文本的元素并输出其计算样式 + 盒子
 * 用法: node scripts/_chk-styles.mjs <url> <text> [outJson]
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const URL_ = process.argv[2];
const TEXT = process.argv[3] || '';
const OUT = process.argv[4] || '';
const PORT = 9351;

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
await new Promise((r) => setTimeout(r, Number(process.env.WAIT_MS || 7000)));

const expr = `(() => {
  const want = ${JSON.stringify(TEXT)};
  const all = [...document.querySelectorAll('*')];
  const hits = all.filter(el => {
    if (el.children.length) return false;
    const t = (el.textContent || '').trim();
    return want && t.includes(want);
  });
  const dump = (el) => {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return {
      tag: el.tagName,
      text: (el.textContent || '').trim().slice(0, 40),
      cls: el.className && el.className.toString ? el.className.toString() : '',
      rect: { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) },
      style: {
        display: cs.display, flexDirection: cs.flexDirection,
        alignItems: cs.alignItems, justifyContent: cs.justifyContent,
        height: cs.height, width: cs.width, minHeight: cs.minHeight,
        borderRadius: cs.borderRadius, border: cs.border, borderWidth: cs.borderWidth,
        borderColor: cs.borderColor, background: cs.backgroundColor,
        color: cs.color, boxShadow: cs.boxShadow, padding: cs.padding,
        fontSize: cs.fontSize, fontWeight: cs.fontWeight, textAlign: cs.textAlign,
      },
      parent: el.parentElement ? {
        tag: el.parentElement.tagName,
        cls: el.parentElement.className ? el.parentElement.className.toString() : '',
        style: (() => { const c = getComputedStyle(el.parentElement); const rr = el.parentElement.getBoundingClientRect();
          return { display: c.display, height: c.height, width: c.width, borderRadius: c.borderRadius, border: c.border, background: c.backgroundColor, alignItems: c.alignItems, justifyContent: c.justifyContent, rect: {x:+rr.x.toFixed(1),y:+rr.y.toFixed(1),w:+rr.width.toFixed(1),h:+rr.height.toFixed(1)} }; })(),
      } : null,
    };
  };
  return JSON.stringify({ count: hits.length, hits: hits.map(dump) });
})()`;

const res = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
const v = res.result?.result?.value;
if (OUT && v) fs.writeFileSync(OUT, v);
console.log(v ?? JSON.stringify(res.result?.exceptionDetails, null, 2));

ws.close();
proc.kill();
process.exit(0);
