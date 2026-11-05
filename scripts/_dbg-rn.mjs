/**
 * 调试：查看 RN Web 里 FCard 元素的实际 class / style。
 */
import { spawn } from 'node:child_process';

const ROUTE = process.argv[2] ?? 'Ipo';
const PORT = 9387;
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
await send('Page.navigate', { url: `http://localhost:8081/?route=${ROUTE}` });
await new Promise((r) => setTimeout(r, 10000));

const res = await send('Runtime.evaluate', {
  expression: `(() => {
  const root = document.querySelector('[data-testid="route-${ROUTE}"]');
  const sc = [...root.querySelectorAll('*')].find((e) => getComputedStyle(e).overflowY === 'auto');
  const out = [];
  for (const e of sc.querySelectorAll('*')) {
    const cs = getComputedStyle(e);
    if (cs.boxShadow && cs.boxShadow !== 'none') {
      out.push({ cls: e.className, shadow: cs.boxShadow, rad: cs.borderRadius });
      if (out.length > 8) break;
    }
  }
  return JSON.stringify(out, null, 1);
})()`,
  returnByValue: true,
});
console.log(res.result?.result?.value);
ws.close();
proc.kill();
process.exit(0);
