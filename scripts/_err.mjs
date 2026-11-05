// 抓 RN Web 的运行时错误（导航后监听 console + exception）
import { spawn } from 'node:child_process';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9421;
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
const logs = [];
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
    return;
  }
  if (m.method === 'Runtime.consoleAPICalled') {
    const txt = m.params.args
      .map((a) => a.value ?? a.description ?? a.unserializableValue ?? '')
      .join(' ')
      .slice(0, 500);
    logs.push('[' + m.params.type + '] ' + txt);
  }
  if (m.method === 'Runtime.exceptionThrown') {
    const d = m.params.exceptionDetails;
    logs.push(
      '[EXC] ' +
        (d.exception?.description || d.exception?.value || d.text || '').slice(0, 700),
    );
  }
});
await new Promise((r) => ws.on('open', r));
await send('Page.enable');
await send('Runtime.enable');
await send('Log.enable');
await send('Emulation.setDeviceMetricsOverride', {
  width: 390,
  height: 844,
  deviceScaleFactor: 2,
  mobile: true,
});
const url = process.argv[2] || 'http://localhost:8082/?route=Detail&code=00700';
await send('Page.navigate', { url });
await new Promise((r) => setTimeout(r, 12000));
const r = await send('Runtime.evaluate', {
  expression: `JSON.stringify({rootKids:document.getElementById('root')?.children.length, len:document.body.innerText.length})`,
  returnByValue: true,
});
console.log('STATE:', r.result.result.value);
console.log('--- LOGS ---');
console.log(logs.join('\n'));
const fs = await import('node:fs');
const s = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync('.tmp-err.png', Buffer.from(s.result.data, 'base64'));
console.log('saved .tmp-err.png');
ws.close();
proc.kill();
process.exit(0);
