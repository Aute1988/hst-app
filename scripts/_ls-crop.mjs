// 截取横屏页并裁剪价格轴文字区域放大
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const URL_ = process.argv[2] || 'http://localhost:8082/?route=Landscape';
const OUT = process.argv[3] || '.tmp-ls-crop.png';
const CROP = process.argv[4] || '0,0,390,844'; // x,y,w,h in CSS px
const ZOOM = Number(process.argv[5] || 3);

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--no-sandbox',
    '--remote-debugging-port=9340',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);

await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9340/json/list')).json();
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

const shot = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync(OUT, Buffer.from(shot.result.data, 'base64'));
console.log('saved', OUT);

const [x, y, w, h] = CROP.split(',').map(Number);
const clipped = await send('Page.captureScreenshot', {
  format: 'png',
  clip: { x, y, width: w, height: h, scale: ZOOM },
});
fs.writeFileSync(OUT.replace('.png', '-crop.png'), Buffer.from(clipped.result.data, 'base64'));
console.log('saved', OUT.replace('.png', '-crop.png'));

ws.close();
proc.kill();
process.exit(0);
