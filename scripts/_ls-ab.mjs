// 横屏模糊 A/B：直接在真实页面上删掉多余分页，测量文字锐度变化
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const URL_ = process.argv[2] || 'http://localhost:8082/?route=Landscape';
const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--no-sandbox',
    '--remote-debugging-port=9341',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9341/json/list')).json();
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
await new Promise((r) => setTimeout(r, 7000));

// 找出横向滚动内容层 & 每个分页
const info = await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Landscape"]');
    const svgs = [...root.querySelectorAll('svg')];
    const svg = svgs[0];
    // 找到 scroll content（最宽的 div）
    let wide = null;
    for (const el of root.querySelectorAll('div')) {
      if (!wide || el.offsetWidth > wide.offsetWidth) wide = el;
    }
    const texts = [...svg.querySelectorAll('text')];
    const t = texts[0];
    const tb = t.getBoundingClientRect();
    return JSON.stringify({
      svgCount: svgs.length,
      wideW: wide && wide.offsetWidth,
      wideH: wide && wide.offsetHeight,
      text: t.textContent,
      tx: Math.round(tb.x), ty: Math.round(tb.y), tw: Math.round(tb.width), th: Math.round(tb.height),
    });
  })()`,
  returnByValue: true,
});
console.log('BEFORE', info.result?.result?.value);

// 截图 BEFORE
const shot1 = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync('.tmp-ls-A-before.png', Buffer.from(shot1.result.data, 'base64'));

// 删除多余分页：只留前 3 个 page div
const del = await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Landscape"]');
    let wide = null;
    for (const el of root.querySelectorAll('div')) {
      if (!wide || el.offsetWidth > wide.offsetWidth) wide = el;
    }
    // wide 是 scroll content；其直接子元素为分页
    const pages = [...wide.children];
    const removed = pages.slice(3).forEach(p => p.remove());
    return JSON.stringify({ total: pages.length, wideWAfter: wide.offsetWidth });
  })()`,
  returnByValue: true,
});
console.log('TRIM', del.result?.result?.value);
await new Promise((r) => setTimeout(r, 1500));

const shot2 = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync('.tmp-ls-A-after.png', Buffer.from(shot2.result.data, 'base64'));

const info2 = await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Landscape"]');
    let wide = null;
    for (const el of root.querySelectorAll('div')) {
      if (!wide || el.offsetWidth > wide.offsetWidth) wide = el;
    }
    return JSON.stringify({ wideW: wide && wide.offsetWidth, wideH: wide && wide.offsetHeight });
  })()`,
  returnByValue: true,
});
console.log('AFTER', info2.result?.result?.value);
console.log('saved .tmp-ls-A-before.png / .tmp-ls-A-after.png');

ws.close();
proc.kill();
process.exit(0);
