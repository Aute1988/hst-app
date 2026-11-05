// 定位每个文字元素并测量锐度
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--no-sandbox',
    '--remote-debugging-port=9362',
    '--window-size=900,1400',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2200));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9362/json/list')).json();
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

const loc = await send('Runtime.evaluate', {
  expression: `(() => {
    const out = [];
    const marks = [...document.querySelectorAll('.lbl')].map(e => {
      const r = e.getBoundingClientRect();
      return { label: e.textContent, x: Math.round(r.x), y: Math.round(r.y) };
    });
    // 收集所有含 393.96 的元素
    const cands = [...document.querySelectorAll('text,div')].filter(e =>
      (e.textContent||'').trim().startsWith('393.96') && e.children.length === 0 || e.tagName==='text');
    for (const c of cands) {
      const r = c.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) continue;
      out.push({ txt: (c.textContent||'').slice(0,20), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) });
    }
    return JSON.stringify({ marks, out });
  })()`,
  returnByValue: true,
});
console.log(loc.result?.result?.value);

const shot = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync('.tmp-sc3.png', Buffer.from(shot.result.data, 'base64'));

ws.close();
proc.kill();
process.exit(0);
