// 定点验证：市场页顶部跑马灯是否在走 + 指数卡横向拖动
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--no-sandbox',
    '--remote-debugging-port=9381',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2200));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9381/json/list')).json();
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

// 找跑马灯元素：transform 里有 translateX 的元素
const findMarquee = async () => {
  const r = await send('Runtime.evaluate', {
    expression: `(() => {
      const all = [...document.querySelectorAll('*')];
      const cands = all.filter(e => {
        const t = getComputedStyle(e).transform;
        if (!t || t === 'none') return false;
        const m = t.match(/matrix\\(([^)]+)\\)/);
        if (!m) return false;
        const parts = m[1].split(',').map(Number);
        return Math.abs(parts[4]) > 0.5 && e.offsetWidth > 200;
      });
      return JSON.stringify(cands.slice(0, 5).map(e => {
        const t = getComputedStyle(e).transform;
        const m = t.match(/matrix\\(([^)]+)\\)/);
        const parts = m ? m[1].split(',').map(Number) : [];
        return { cls: (e.className||'').toString().slice(0,60), tx: parts[4], w: e.offsetWidth };
      }));
    })()`,
    returnByValue: true,
  });
  return r.result?.result?.value;
};

console.log('M1', await findMarquee());
await new Promise((r) => setTimeout(r, 3000));
console.log('M2', await findMarquee());
await new Promise((r) => setTimeout(r, 3000));
console.log('M3', await findMarquee());

// 指数卡横向拖动
const drag = await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Market"]') || document.body;
    const el = [...root.querySelectorAll('div')].find(e =>
      e.children.length === 0 && (e.textContent||'').trim() === '上证指数');
    if (!el) return 'nf';
    // 找横向滚动容器
    let sc = null;
    for (const x of root.querySelectorAll('div')) {
      if (x.scrollWidth > x.clientWidth + 50 && x.clientHeight < 300) { sc = x; break; }
    }
    if (!sc) return 'nf-scroll';
    const before = sc.scrollLeft;
    const r = el.getBoundingClientRect();
    const cx = r.x + 10, cy = r.y + 8;
    const opts = { bubbles: true, cancelable: true, clientX: cx, clientY: cy, pointerId: 1, isPrimary: true, button: 0 };
    el.dispatchEvent(new PointerEvent('pointerdown', { ...opts, buttons: 1 }));
    for (let i = 1; i <= 6; i++) {
      el.dispatchEvent(new PointerEvent('pointermove', { ...opts, clientX: cx - i * 15, buttons: 1 }));
    }
    el.dispatchEvent(new PointerEvent('pointerup', { ...opts, clientX: cx - 90, buttons: 0 }));
    return JSON.stringify({ before, after: sc.scrollLeft });
  })()`,
  returnByValue: true,
});
console.log('DRAG', drag.result?.result?.value);
await new Promise((r) => setTimeout(r, 800));

const drag2 = await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Market"]') || document.body;
    let sc = null;
    for (const x of root.querySelectorAll('div')) {
      if (x.scrollWidth > x.clientWidth + 50 && x.clientHeight < 300) { sc = x; break; }
    }
    return JSON.stringify({ scrollLeft: sc ? sc.scrollLeft : null });
  })()`,
  returnByValue: true,
});
console.log('DRAG-AFTER', drag2.result?.result?.value);

const shot = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync('.tmp-market.png', Buffer.from(shot.result.data, 'base64'));
console.log('saved');
ws.close();
proc.kill();
process.exit(0);
