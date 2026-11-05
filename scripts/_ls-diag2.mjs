// 诊断横屏 K 线模糊 v2 —— 找旋转层 & 缩放
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const URL_ = process.argv[2] || 'http://localhost:8082/?route=Landscape';
const OUT = process.argv[3] || '.tmp-ls-diag2.png';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--no-sandbox',
    '--remote-debugging-port=9339',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);

await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9339/json/list')).json();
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
await send('Page.navigate', { url: URL_ });
await new Promise((r) => setTimeout(r, 6000));

const expr = `(() => {
  const root = document.querySelector('[data-testid="route-Landscape"]');
  if (!root) return 'no root';
  const out = { dpr: devicePixelRatio, inner: [innerWidth, innerHeight] };
  const all = [...document.querySelectorAll('*')];
  const withT = all.filter(e => {
    const t = getComputedStyle(e).transform;
    return t && t !== 'none' && t !== 'matrix(1, 0, 0, 1, 0, 0)';
  }).slice(0, 8).map(e => {
    const c = getComputedStyle(e);
    const r = e.getBoundingClientRect();
    return { tag: e.tagName, cls: (e.className||'').toString().slice(0,60), transform: c.transform, transformOrigin: c.transformOrigin, rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)], offW: e.offsetWidth, offH: e.offsetHeight };
  });
  out.transformed = withT;
  const svg = root.querySelector('svg');
  if (svg) {
    const p = svg.parentElement;
    const chain = [];
    let e = svg;
    for (let i=0;i<10&&e;i++){
      const c = getComputedStyle(e);
      const r = e.getBoundingClientRect();
      chain.push({tag:e.tagName, t:c.transform, w:Math.round(r.width), h:Math.round(r.height), ow:e.offsetWidth, oh:e.offsetHeight});
      e = e.parentElement;
    }
    out.svgChain = chain;
  }
  return JSON.stringify(out, null, 1);
})()`;
const res = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
console.log(res.result?.result?.value ?? JSON.stringify(res));

const shot = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync(OUT, Buffer.from(shot.result.data, 'base64'));
console.log('saved', OUT);

ws.close();
proc.kill();
process.exit(0);
