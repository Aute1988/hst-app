// 全页逐帧差分：检测原型资讯页在暗夜主题下是否存在任何动画
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import sharp from 'sharp';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9411;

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

const themes = ['dark', 'gold', 'white'];
for (const theme of themes) {
  await send('Runtime.evaluate', {
    expression: `document.getElementById('app').dataset.theme='${theme}';switchTab('news');`,
  });
  await new Promise((r) => setTimeout(r, 1200));
  const frames = [];
  for (let k = 0; k < 3; k += 1) {
    const s = await send('Page.captureScreenshot', { format: 'png' });
    frames.push(Buffer.from(s.result.data, 'base64'));
    await new Promise((r) => setTimeout(r, 800));
  }
  const a = await sharp(frames[0]).raw().toBuffer({ resolveWithObject: true });
  const b = await sharp(frames[2]).raw().toBuffer({ resolveWithObject: true });
  let maxD = 0;
  let maxY = -1;
  const hot = [];
  for (let y = 0; y < a.info.height; y += 1) {
    let d = 0;
    for (let x = 0; x < a.info.width; x += 1) {
      const i = (y * a.info.width + x) * a.info.channels;
      const dd =
        Math.abs(a.data[i] - b.data[i]) +
        Math.abs(a.data[i + 1] - b.data[i + 1]) +
        Math.abs(a.data[i + 2] - b.data[i + 2]);
      if (dd > d) d = dd;
    }
    if (d > maxD) {
      maxD = d;
      maxY = y;
    }
    if (d > 12) hot.push(`${y}:${d}`);
  }
  console.log(
    `[${theme}] 全页最大像素差 = ${maxD} @y=${maxY}；显著变化行数 = ${hot.length}`,
  );
  console.log('  ', hot.slice(0, 25).join(' '));
  fs.writeFileSync(`.tmp-anim-${theme}.png`, frames[0]);
}

ws.close();
proc.kill();
process.exit(0);
