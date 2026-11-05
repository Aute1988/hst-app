/**
 * 调试：验证原型运行期的抽取表达式能否拿到数据。
 */
import { spawn } from 'node:child_process';

const FN = process.argv[2] ?? '新股IPO';
const PORT = 9378;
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
await send('Page.navigate', { url: 'file:///D:/Users/Administrator/Desktop/hst/index.html' });
await new Promise((r) => setTimeout(r, 2200));

const res = await send('Runtime.evaluate', {
  expression: `(() => {
  const app = document.getElementById('app');
  try { localStorage.setItem('hst_logged','1'); localStorage.setItem('hst_opened','1'); S.logged=true; S.opened=true; } catch(e){}
  let err = null;
  try { F[${JSON.stringify(FN)}](); } catch(e) { err = e.message; }
  const subs = document.querySelectorAll('#app .sub');
  const last = subs[subs.length-1];
  const root = last ? (last.querySelector('.fbody') || last) : null;
  return JSON.stringify({
    err,
    subs: subs.length,
    rootCls: root ? root.className : null,
    rootKids: root ? root.children.length : 0,
    rootRect: root ? root.getBoundingClientRect().height : 0,
    firstKidCls: root && root.children[0] ? root.children[0].className : null,
  }, null, 1);
})()`,
  returnByValue: true,
});
console.log(res.result?.result?.value);
if (res.result?.exceptionDetails) console.log(JSON.stringify(res.result.exceptionDetails, null, 1));
ws.close();
proc.kill();
process.exit(0);
