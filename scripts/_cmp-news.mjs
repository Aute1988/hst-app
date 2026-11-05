// 原型 vs RN 暗夜资讯页：同尺寸截图 + 逐行亮度差
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import sharp from 'sharp';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

async function grab(port, url, evalJs, out, dsf = 2) {
  const proc = spawn(
    chrome,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--remote-debugging-port=' + port,
      '--window-size=390,844',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  await new Promise((r) => setTimeout(r, 2500));
  const { default: WS } = await import('ws');
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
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
    deviceScaleFactor: dsf,
    mobile: true,
  });
  if (process.env.LS) {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: process.env.LS });
  }
  await send('Page.navigate', { url });
  await new Promise((r) => setTimeout(r, 3500));
  if (evalJs) {
    await send('Runtime.evaluate', { expression: evalJs });
    await new Promise((r) => setTimeout(r, 2500));
  }
  await new Promise((r) => setTimeout(r, 2500));
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
  console.log('saved', out);
  ws.close();
  proc.kill();
  await new Promise((r) => setTimeout(r, 600));
}

await grab(
  9401,
  'http://localhost:9455/20261102.html',
  "document.getElementById('app').dataset.theme='dark';switchTab('news');",
  '.tmp-cmp-proto.png',
);

await grab(
  9402,
  'http://localhost:8082/',
  "window.dispatchEvent(new CustomEvent('hst:set-tab',{detail:'news'}));",
  '.tmp-cmp-rn.png',
);

const A = await sharp('.tmp-cmp-proto.png').raw().toBuffer({ resolveWithObject: true });
const B = await sharp('.tmp-cmp-rn.png').raw().toBuffer({ resolveWithObject: true });
console.log('proto', A.info.width, A.info.height, ' rn', B.info.width, B.info.height);

function rowMean(buf, info, y) {
  let sum = 0;
  let n = 0;
  for (let x = 0; x < info.width; x += 2) {
    const i = (y * info.width + x) * info.channels;
    sum += (buf[i] + buf[i + 1] + buf[i + 2]) / 3;
    n += 1;
  }
  return sum / n;
}
const out = [];
for (let y = 0; y < Math.min(A.info.height, B.info.height); y += 2) {
  const d = Math.abs(rowMean(A.data, A.info, y) - rowMean(B.data, B.info, y));
  out.push(`${y}:${d.toFixed(1)}`);
}
console.log(out.join(' '));
process.exit(0);
