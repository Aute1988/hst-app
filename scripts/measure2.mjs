// 量测某个 URL 下指定选择器的几何信息 / 执行交互后截图
// 用法: node scripts/measure2.mjs <url> <expr> [waitMs] [out.png]
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const URL_ = process.argv[2];
const EXPR = process.argv[3] || '1';
const WAIT = Number(process.argv[4] || 5000);
const OUT = process.argv[5] || '';

const chrome =
  process.env.CHROME_PATH ||
  'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(chrome, [
  '--headless=new',
  '--disable-gpu',
  '--no-sandbox',
  '--remote-debugging-port=9336',
  '--window-size=390,844',
  'about:blank',
]);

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
await send('Page.navigate', { url: URL_ });
await new Promise((r) => setTimeout(r, WAIT));

const res = await send('Runtime.evaluate', {
  expression: `(async () => { try { return JSON.stringify(await (async () => { ${EXPR} })()); } catch(e) { return 'ERR: ' + e.message; } })()`,
  returnByValue: true,
  awaitPromise: true,
});
console.log(res.result?.result?.value ?? JSON.stringify(res));
if (OUT) {
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(OUT, Buffer.from(shot.result.data, 'base64'));
  console.log('saved', OUT);
}
ws.close();
proc.kill();
process.exit(0);
