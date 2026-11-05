/**
 * 在任意 URL（file:// 或 http://）执行 JS 并输出结果
 * 用法: node scripts/_eval-any.mjs <url> <jsFile>
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const URL_ = process.argv[2];
const JS_FILE = process.argv[3];
const PORT = 9371;

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--hide-scrollbars',
    `--remote-debugging-port=${PORT}`,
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
  deviceScaleFactor: 2,
  mobile: true,
});
await send('Page.navigate', { url: URL_ });
await new Promise((r) => setTimeout(r, Number(process.env.WAIT_MS || 3000)));

const expr = fs.readFileSync(JS_FILE, 'utf8');
if (process.env.PRE_JS) {
  const pre = fs.readFileSync(process.env.PRE_JS, 'utf8');
  await send('Runtime.evaluate', { expression: pre, returnByValue: true, awaitPromise: true });
  await new Promise((r) => setTimeout(r, 1500));
}
const res = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
if (res.result?.exceptionDetails) {
  console.error('EXCEPTION:', JSON.stringify(res.result.exceptionDetails, null, 2));
} else {
  const v = res.result?.result?.value;
  console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 2));
}
ws.close();
proc.kill();
process.exit(0);
