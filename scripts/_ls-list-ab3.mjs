// 定点验证：只移除 scale(1) 包装层（保留页面旋转），对比底部列表文字锐度
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const URL_ = process.argv[2] || 'http://localhost:8083/?route=Landscape';
const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--remote-debugging-port=9413',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9413/json/list')).json();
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
  width: 390,
  height: 844,
  deviceScaleFactor: 2,
  mobile: true,
});
await send('Page.navigate', { url: URL_ });
await new Promise((r) => setTimeout(r, 10000));

// 只截取「宁德时代」这一项的屏幕区域
const TARGET = { x: 25, y: 25, w: 35, h: 65 };

async function shot(file) {
  const s = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(file, Buffer.from(s.result.data, 'base64'));
  console.log('saved', file);
}

await shot('.tmp-ls-b-before.png');

// 只移除 identity scale（matrix(1,0,0,1,0,0)）—— 保留 90° 页面旋转
const r = await send('Runtime.evaluate', {
  expression: `(() => {
    let n = 0;
    for (const el of document.querySelectorAll('*')) {
      const cs = getComputedStyle(el);
      const t = cs.transform;
      if (t && t !== 'none' && t !== 'matrix(1, 0, 0, 1, 0, 0)') continue;
      if (t && t !== 'none') { el.style.transform = 'none'; n++; }
    }
    return n;
  })()`,
});
console.log('removed identity-scale layers:', r.result?.result?.value);
await new Promise((r2) => setTimeout(r2, 1500));
await shot('.tmp-ls-b-after.png');

ws.close();
proc.kill();
process.exit(0);
