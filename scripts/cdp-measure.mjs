// 用 CDP 量测原型页面的 .sec-h 几何信息
import { spawn } from 'node:child_process';

const URL_ = process.argv[2] || 'http://localhost:8899/index.html';
const EXPR = process.argv[3] || 'null';

const chrome =
  process.env.CHROME_PATH ||
  'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(chrome, [
  '--headless=new',
  '--disable-gpu',
  '--no-sandbox',
  '--remote-debugging-port=9333',
  '--window-size=390,844',
  'about:blank',
]);

await new Promise((r) => setTimeout(r, 2500));

async function cdpTargets() {
  const res = await fetch('http://127.0.0.1:9333/json/list');
  return res.json();
}

const targets = await cdpTargets();
const page = targets.find((t) => t.type === 'page');

const { default: WS } = await import('ws').catch(() => ({ default: null }));

if (!WS) {
  console.error('ws not available');
  proc.kill();
  process.exit(1);
}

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
await send('Page.navigate', { url: URL_ });
await new Promise((r) => setTimeout(r, 3500));

const res = await send('Runtime.evaluate', {
  expression: `(() => { ${EXPR} })()`,
  returnByValue: true,
});
console.log(JSON.stringify(res.result?.result?.value ?? res.result, null, 2));

ws.close();
proc.kill();
process.exit(0);
