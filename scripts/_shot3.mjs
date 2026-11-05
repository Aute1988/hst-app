// RN 应用截图（可指定 URL、等待时间、输出）
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const URL_ = process.argv[2] || 'http://localhost:8081';
const WAIT = Number(process.argv[3] || 6000);
const OUT = process.argv[4] || '.tmp-shot.png';
const EVAL = process.argv[5] || '';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--remote-debugging-port=9336',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);

await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9336/json/list')).json();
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
// 可选：先注入 localStorage（必须在导航前）
if (process.env.LS) {
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: process.env.LS,
  });
}
await send('Page.navigate', { url: URL_ });
await new Promise((r) => setTimeout(r, 3000));
if (EVAL) {
  await send('Runtime.evaluate', { expression: EVAL });
  await new Promise((r) => setTimeout(r, 1500));
}
await new Promise((r) => setTimeout(r, WAIT));

const shot = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync(OUT, Buffer.from(shot.result.data, 'base64'));
console.log('saved', OUT);

ws.close();
proc.kill();
process.exit(0);
