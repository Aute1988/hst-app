// 诊断横屏 K 线模糊：检查 SVG 尺寸 / viewBox / 文字渲染
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const URL_ = process.argv[2] || 'http://localhost:8082/?route=Landscape';
const OUT = process.argv[3] || '.tmp-ls-diag.png';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--remote-debugging-port=9338',
    '--window-size=390,844',
    '--force-device-scale-factor=2',
    'about:blank',
  ],
  { stdio: 'ignore' },
);

await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9338/json/list')).json();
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
await new Promise((r) => setTimeout(r, 6000));

const expr = `(() => {
  const root = document.querySelector('[data-testid="route-Landscape"]');
  const svg = root && root.querySelector('svg');
  const out = { dpr: window.devicePixelRatio, inner: [innerWidth, innerHeight] };
  if (!svg) { out.err = 'no svg'; return JSON.stringify(out); }
  const cs = getComputedStyle(svg);
  out.svgAttr = { w: svg.getAttribute('width'), h: svg.getAttribute('height'), vb: svg.getAttribute('viewBox') };
  out.svgCss = { w: cs.width, h: cs.height };
  const r = svg.getBoundingClientRect();
  out.svgRect = { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
  // 找旋转层
  let rot = svg;
  const chain = [];
  for (let i = 0; i < 8 && rot; i++) {
    const c = getComputedStyle(rot);
    chain.push({ tag: rot.tagName, transform: c.transform, w: Math.round(rot.getBoundingClientRect().width), h: Math.round(rot.getBoundingClientRect().height) });
    rot = rot.parentElement;
  }
  out.chain = chain;
  const t = svg.querySelector('text');
  if (t) {
    const tb = t.getBoundingClientRect();
    const tcs = getComputedStyle(t);
    out.text = { txt: t.textContent, fs: tcs.fontSize, ff: tcs.fontFamily, rect: { x: Math.round(tb.x), y: Math.round(tb.y), w: Math.round(tb.width), h: Math.round(tb.height) } };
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
