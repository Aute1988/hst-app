// 定点验证（v3）：确认 PanResponder 已挂到指数卡上 + 滚动条滑块尺寸
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--no-sandbox',
    '--remote-debugging-port=9383',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2200));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9383/json/list')).json();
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
await send('Page.navigate', { url: 'http://localhost:8082/?route=Market' });
await new Promise((r) => setTimeout(r, 7000));

const dom = await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Market"]') || document.body;
    // 找包含「上证指数」的**卡片容器**（不是文本节点）
    const el = [...root.querySelectorAll('div')].find(e =>
      (e.textContent||'').includes('上证指数') && e.children.length <= 3 &&
      e.getBoundingClientRect().width > 60);
    const cards = [...root.querySelectorAll('div')].filter(e => {
      const t = (e.textContent||'');
      return /上证指数|深证成指|创业板指/.test(t) && e.getBoundingClientRect().width > 60 && e.getBoundingClientRect().width < 200 && e.getBoundingClientRect().height > 50;
    });
    const info = cards.slice(0, 4).map(c => {
      const r = c.getBoundingClientRect();
      return {
        txt: (c.textContent||'').slice(0, 20),
        x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
        touchAction: getComputedStyle(c).touchAction,
      };
    });
    // 滚动条滑块（高度 4px、宽度按比例）
    const thumbs = [...root.querySelectorAll('div')].filter(e => {
      const r = e.getBoundingClientRect();
      const cs = getComputedStyle(e);
      return r.height >= 3 && r.height <= 6 && r.width >= 20 && r.width <= 390 &&
        cs.position === 'absolute' && cs.backgroundColor !== 'rgba(0, 0, 0, 0)';
    }).map(e => {
      const r = e.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), bg: getComputedStyle(e).backgroundColor };
    });
    return JSON.stringify({ cards: info, thumbs, found: !!el }, null, 1);
  })()`,
  returnByValue: true,
});
console.log(dom.result?.result?.value);

console.log('saved');
ws.close();
proc.kill();
process.exit(0);
