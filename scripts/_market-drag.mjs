// 定点验证（v2）：用真实鼠标事件测试指数卡横向拖动
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--no-sandbox',
    '--remote-debugging-port=9382',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2200));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9382/json/list')).json();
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

// 找到指数卡滚动容器与「上证指数」位置
const info = await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Market"]') || document.body;
    // 指数卡容器（含名称 + 宽度 100~200）
    const el = [...root.querySelectorAll('div')].find(e => {
      const t = (e.textContent||'');
      const r = e.getBoundingClientRect();
      return t.includes('上证指数') && e.children.length <= 3 && r.width > 80 && r.width < 200 && r.height > 60;
    });
    if (!el) return JSON.stringify({ err: 'nf' });
    let sc = null, p = el;
    for (let i = 0; i < 8 && p; i++) {
      if (p.scrollWidth > p.clientWidth + 50) { sc = p; break; }
      p = p.parentElement;
    }
    const r = el.getBoundingClientRect();
    const sr = sc ? sc.getBoundingClientRect() : null;
    return JSON.stringify({
      text: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      scroll: sc ? { left: sc.scrollLeft, w: sc.scrollWidth, cw: sc.clientWidth, x: Math.round(sr.x), y: Math.round(sr.y) } : null,
    });
  })()`,
  returnByValue: true,
});
console.log('INFO', info.result?.result?.value);
const o = JSON.parse(info.result.result.value);
if (!o.scroll) { console.log('no scroll container'); process.exit(0); }

const sx = o.text.x + 6;
const sy = o.text.y + 6;

await send('Input.dispatchMouseEvent', {
  type: 'mousePressed', x: sx, y: sy, button: 'left', buttons: 1, clickCount: 1,
});
for (let i = 1; i <= 10; i++) {
  await send('Input.dispatchMouseEvent', {
    type: 'mouseMoved', x: sx - i * 12, y: sy, button: 'left', buttons: 1,
  });
  await new Promise((r) => setTimeout(r, 30));
}
await send('Input.dispatchMouseEvent', {
  type: 'mouseReleased', x: sx - 120, y: sy, button: 'left', buttons: 0, clickCount: 1,
});
await new Promise((r) => setTimeout(r, 800));

const after = await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Market"]') || document.body;
    const el = [...root.querySelectorAll('div')].find(e =>
      e.children.length === 0 && (e.textContent||'').trim() === '上证指数');
    let sc = null, p = el;
    for (let i = 0; i < 8 && p; i++) {
      if (p.scrollWidth > p.clientWidth + 50) { sc = p; break; }
      p = p.parentElement;
    }
    return JSON.stringify({ scrollLeft: sc ? sc.scrollLeft : null });
  })()`,
  returnByValue: true,
});
console.log('AFTER-DRAG', after.result?.result?.value);

// 测试滚动条滑块拖动
const bar = await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Market"]') || document.body;
    // 找 4px 高的滑块
    const all = [...root.querySelectorAll('div')].filter(e => {
      const r = e.getBoundingClientRect();
      return r.height <= 8 && r.height >= 2 && r.width > 15 && r.width < 380;
    });
    if (!all.length) return JSON.stringify({ err: 'no thumb' });
    const t = all[0];
    const r = t.getBoundingClientRect();
    return JSON.stringify({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) });
  })()`,
  returnByValue: true,
});
console.log('BAR', bar.result?.result?.value);
const bv = bar.result?.result?.value;
if (bv && !JSON.parse(bv).err) {
  const b = JSON.parse(bv);
  const before = JSON.parse(
    (
      await send('Runtime.evaluate', {
        expression: `(() => {
          const root = document.querySelector('[data-testid="route-Market"]') || document.body;
          const el = [...root.querySelectorAll('div')].find(e =>
            e.children.length === 0 && (e.textContent||'').trim() === '上证指数');
          let sc = null, p = el;
          for (let i = 0; i < 8 && p; i++) { if (p.scrollWidth > p.clientWidth + 50) { sc = p; break; } p = p.parentElement; }
          return JSON.stringify({ left: sc ? sc.scrollLeft : null });
        })()`,
        returnByValue: true,
      })
    ).result.result.value,
  ).left;

  const bx = b.x + b.w / 2;
  const by = b.y + b.h / 2;
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: bx, y: by, button: 'left', buttons: 1, clickCount: 1 });
  for (let i = 1; i <= 10; i++) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: bx + i * 10, y: by, button: 'left', buttons: 1 });
    await new Promise((r) => setTimeout(r, 30));
  }
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: bx + 100, y: by, button: 'left', buttons: 0, clickCount: 1 });
  await new Promise((r) => setTimeout(r, 600));

  const afterBar = await send('Runtime.evaluate', {
    expression: `(() => {
      const root = document.querySelector('[data-testid="route-Market"]') || document.body;
      const el = [...root.querySelectorAll('div')].find(e =>
        e.children.length === 0 && (e.textContent||'').trim() === '上证指数');
      let sc = null, p = el;
      for (let i = 0; i < 8 && p; i++) { if (p.scrollWidth > p.clientWidth + 50) { sc = p; break; } p = p.parentElement; }
      return JSON.stringify({ left: sc ? sc.scrollLeft : null });
    })()`,
    returnByValue: true,
  });
  console.log('BAR-DRAG before=', before, 'after=', JSON.parse(afterBar.result.result.value).left);
}

const shot = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync('.tmp-market2.png', Buffer.from(shot.result.data, 'base64'));
console.log('saved');
ws.close();
proc.kill();
process.exit(0);
