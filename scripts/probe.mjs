// 通用：在 RN Web(8081) 与原型(8899) 上执行同一段表达式并截图
// 用法: node scripts/probe.mjs <url> <exprFile> [waitMs] [out.png]
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const URL_ = process.argv[2];
const EXPR = fs.readFileSync(process.argv[3], 'utf8');
const WAIT = Number(process.argv[4] || 6000);
const OUT = process.argv[5] || '';

const chrome =
  process.env.CHROME_PATH ||
  'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(chrome, [
  '--headless=new',
  '--disable-gpu',
  '--no-sandbox',
  '--remote-debugging-port=9337',
  '--window-size=390,844',
  'about:blank',
]);

await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9337/json/list')).json();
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
await new Promise((r) => setTimeout(r, WAIT));

const res = await send('Runtime.evaluate', {
  expression: `(async()=>{return await (async()=>{${EXPR}})()})()`,
  awaitPromise: true,
  returnByValue: true,
});
console.log(JSON.stringify(res.result?.result?.value ?? res.result, null, 1));

if (OUT) {
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(OUT, Buffer.from(shot.result.data, 'base64'));
  console.log('saved', OUT);
}

ws.close();
proc.kill();
