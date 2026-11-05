// 并排量测原型(8899) 与 RN(8081) 的指定选择器几何信息
// 用法: node scripts/compare.mjs '<选择器表达式>' [protoPath] [rnPath]
import { spawn } from 'node:child_process';

const SEL = process.argv[2] || 'document.querySelectorAll(".sec-h")';
const PROTO = process.argv[3] || '/index.html';
const RN = process.argv[4] || '/';

const chrome =
  process.env.CHROME_PATH ||
  'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(chrome, [
  '--headless=new',
  '--disable-gpu',
  '--no-sandbox',
  '--remote-debugging-port=9334',
  '--window-size=390,844',
  'about:blank',
]);

await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9334/json/list')).json();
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

async function grab(url, label) {
  await send('Page.navigate', { url });
  await new Promise((r) => setTimeout(r, 6000));
  const res = await send('Runtime.evaluate', {
    expression: `(() => { try { return ${SEL}; } catch (e) { return { error: String(e) }; } })()`,
    returnByValue: true,
  });
  const v = res.result?.result?.value;
  console.log('===== ' + label + ' =====');
  console.log(JSON.stringify(v, null, 2));
  return v;
}

await grab('http://localhost:8899' + PROTO, 'PROTO ' + PROTO);
await grab('http://localhost:8081' + RN, 'RN ' + RN);

ws.close();
proc.kill();
process.exit(0);
