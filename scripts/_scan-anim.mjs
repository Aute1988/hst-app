// 检测原型资讯页在暗夜主题下是否存在动画光带（对多帧逐行亮度做差）
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import sharp from 'sharp';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9399;

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--remote-debugging-port=' + PORT,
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
  deviceScaleFactor: 1,
  mobile: true,
});
await send('Page.navigate', { url: 'http://localhost:9455/20261102.html' });
await new Promise((r) => setTimeout(r, 4000));
await send('Runtime.evaluate', {
  expression:
    "document.getElementById('app').dataset.theme='dark';switchTab('news');",
});
await new Promise((r) => setTimeout(r, 1500));

const frames = [];
for (let k = 0; k < 4; k += 1) {
  const s = await send('Page.captureScreenshot', { format: 'png' });
  frames.push(Buffer.from(s.result.data, 'base64'));
  await new Promise((r) => setTimeout(r, 600));
}
for (let k = 0; k < 4; k += 1) {
  fs.writeFileSync(`.tmp-proto-frame${k}.png`, frames[k]);
}

// 逐行亮度
async function rows(buf, y0, y1) {
  const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true });
  const out = [];
  for (let y = y0; y < y1; y += 1) {
    let sum = 0;
    let n = 0;
    for (let x = 0; x < info.width; x += 2) {
      const i = (y * info.width + x) * info.channels;
      sum += (data[i] + data[i + 1] + data[i + 2]) / 3;
      n += 1;
    }
    out.push(Math.round((sum / n) * 10) / 10);
  }
  return out;
}
const r0 = await rows(frames[0], 40, 200);
const r1 = await rows(frames[3], 40, 200);
const diff = r0.map((v, i) => Math.abs(v - r1[i]));
const max = Math.max(...diff);
console.log('max row diff between frame0 and frame3:', max);
diff.forEach((d, i) => {
  if (d > 1) console.log('y=' + (40 + i), 'd=' + d.toFixed(1));
});

ws.close();
proc.kill();
process.exit(0);
