// 定点验证：横屏页底部「切换标的」文字 —— 有/无 scale(1) 包装层的锐度对比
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
    '--remote-debugging-port=9412',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9412/json/list')).json();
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

// 收集底部列表（13px / 600）文字的 CSS 矩形
const probe = await send('Runtime.evaluate', {
  expression: `(() => {
    const all = [...document.querySelectorAll('div')];
    const names = ['阿里巴巴','贵州茅台','中国平安','腾讯控股','宁德时代','招商银行'];
    const out = [];
    for (const el of all) {
      if (el.children.length) continue;
      const t = (el.textContent||'').trim();
      if (!names.some(n => t.includes(n))) continue;
      const cs = getComputedStyle(el);
      if (cs.fontSize !== '13px') continue;
      const r = el.getBoundingClientRect();
      out.push({ txt: t, x: r.x, y: r.y, w: r.width, h: r.height });
    }
    return JSON.stringify(out);
  })()`,
  returnByValue: true,
});
const items = JSON.parse(probe.result?.result?.value || '[]');
console.log('items:', JSON.stringify(items));

async function clipShot(rects, file) {
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(file, Buffer.from(shot.result.data, 'base64'));
  fs.writeFileSync(file + '.json', JSON.stringify(rects));
  console.log('saved', file);
}

await clipShot(items, '.tmp-ls-list-before.png');

// 去掉所有 transform（等价于「不用 ScalePressable 包装」）
await send('Runtime.evaluate', {
  expression: `(() => {
    let n = 0;
    for (const el of document.querySelectorAll('*')) {
      const cs = getComputedStyle(el);
      if (cs.transform && cs.transform !== 'none') { el.style.transform = 'none'; n++; }
    }
    return n;
  })()`,
});
await new Promise((r) => setTimeout(r, 1500));
await clipShot(items, '.tmp-ls-list-after.png');

ws.close();
proc.kill();
process.exit(0);
