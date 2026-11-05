// 对比「旋转 vs 不旋转」×「SVG vs HTML」的文字锐度
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--no-sandbox',
    '--remote-debugging-port=9361',
    '--window-size=900,1400',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2200));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9361/json/list')).json();
const page = targets.find((t) => t.type === 'page');
const ws = new WS(page.webSocketDebuggerUrl);
let id = 0;
const pending = new Map();
const send = (method, params = {}) => {
  const msgId = ++id;
  ws.send(JSON.stringify({ id: msgId, method, params }));
  return new Promise((resolve) => pending.set(msgId, resolve));
};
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
  width: 900,
  height: 1400,
  deviceScaleFactor: 2,
});
await send('Page.navigate', {
  url: 'file:///d:/Users/Administrator/Desktop/hst/.tmp-sharp-cmp2.html',
});
await new Promise((r) => setTimeout(r, 2500));

const shot = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync('.tmp-sharp-cmp2.png', Buffer.from(shot.result.data, 'base64'));
console.log('saved .tmp-sharp-cmp2.png');
ws.close();
proc.kill();
process.exit(0);
