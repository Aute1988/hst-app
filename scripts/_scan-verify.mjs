// 多帧采样：检测 RN 资讯页头部是否存在横向移动的渐变光带
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import sharp from 'sharp';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9412;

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
await send('Page.addScriptToEvaluateOnNewDocument', {
  source:
    "try{localStorage.setItem('hst.theme',JSON.stringify({name:'dark',riseFall:'redUp',fontSizeLevel:'normal'}))}catch(e){}",
});
await send('Page.navigate', { url: 'http://localhost:8082/' });
await new Promise((r) => setTimeout(r, 4000));
await send('Runtime.evaluate', {
  expression: "window.dispatchEvent(new CustomEvent('hst:set-tab',{detail:'news'}));",
});
await new Promise((r) => setTimeout(r, 2000));

const frames = [];
for (let k = 0; k < 5; k += 1) {
  const s = await send('Page.captureScreenshot', { format: 'png' });
  frames.push(Buffer.from(s.result.data, 'base64'));
  await new Promise((r) => setTimeout(r, 700));
  fs.writeFileSync(`.tmp-scan-f${k}.png`, frames[k]);
}

// 头部区域（y=44..120 逻辑像素）逐列最大亮度随帧变化
async function colMax(buf, y0, y1) {
  const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true });
  const cols = [];
  for (let x = 0; x < info.width; x += 1) {
    let m = 0;
    for (let y = y0; y < y1; y += 1) {
      const i = (y * info.width + x) * info.channels;
      const v = (data[i] + data[i + 1] + data[i + 2]) / 3;
      if (v > m) m = v;
    }
    cols.push(m);
  }
  return cols;
}
const all = [];
for (const f of frames) all.push(await colMax(f, 44, 120));
for (let k = 0; k < all.length; k += 1) {
  // 找最亮的 5% 列的质心
  const sorted = all[k].map((v, i) => ({ v, i })).sort((a, b) => b.v - a.v);
  const top = sorted.slice(0, Math.ceil(sorted.length * 0.05));
  const centroid = top.reduce((s, t) => s + t.i, 0) / top.length;
  console.log(`frame${k}: 最亮5%列质心 x=${centroid.toFixed(1)}  峰值=${top[0].v.toFixed(1)}`);
}
ws.close();
proc.kill();
process.exit(0);
