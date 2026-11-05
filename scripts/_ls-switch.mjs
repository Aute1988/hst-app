// 定点验证：横屏页点击底部股票列表，K 线是否跟着翻页
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--no-sandbox',
    '--remote-debugging-port=9380',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2200));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9380/json/list')).json();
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
await send('Page.navigate', { url: 'http://localhost:8082/?route=Landscape' });
await new Promise((r) => setTimeout(r, 7000));

const before = await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Landscape"]');
    // 顶部标题
    const title = [...root.querySelectorAll('div')].find(e =>
      e.children.length === 0 && (e.textContent||'').trim() === '阿里巴巴');
    // K 线滚动容器
    let sc = null;
    for (const el of root.querySelectorAll('div')) {
      if (el.scrollWidth > el.clientWidth + 100 && el.clientHeight > 100) { sc = el; break; }
    }
    return JSON.stringify({
      title: title ? title.textContent : null,
      scrollLeft: sc ? sc.scrollLeft : null,
      scrollWidth: sc ? sc.scrollWidth : null,
      clientWidth: sc ? sc.clientWidth : null,
    });
  })()`,
  returnByValue: true,
});
console.log('BEFORE', before.result?.result?.value);

// 点击底部列表第 2 个股票名
const clicked = await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Landscape"]');
    // 找「中国平安」这个原生文本节点
    const el = [...root.querySelectorAll('div')].find(e =>
      e.children.length === 0 && (e.textContent||'').trim() === '中国平安');
    if (!el) {
      const names = [...root.querySelectorAll('div')]
        .filter(e => e.children.length === 0)
        .map(e => (e.textContent||'').trim())
        .filter(t => t.length >= 2 && t.length <= 6);
      return JSON.stringify({ err: 'not found', names: names.slice(0, 40) });
    }
    const r = el.getBoundingClientRect();
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: r.x + 5, clientY: r.y + 5, pointerId: 1, isPrimary: true, button: 0, buttons: 1 }));
    el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, clientX: r.x + 5, clientY: r.y + 5, pointerId: 1, isPrimary: true, button: 0, buttons: 0 }));
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: r.x + 5, clientY: r.y + 5 }));
    return JSON.stringify({ ok: true, x: Math.round(r.x), y: Math.round(r.y) });
  })()`,
  returnByValue: true,
});
console.log('CLICK', clicked.result?.result?.value);
await new Promise((r) => setTimeout(r, 2000));

const after = await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Landscape"]');
    let sc = null;
    for (const el of root.querySelectorAll('div')) {
      if (el.scrollWidth > el.clientWidth + 100 && el.clientHeight > 100) { sc = el; break; }
    }
    // 当前可见的 K 线页
    const svgs = [...root.querySelectorAll('svg')];
    const vis = svgs.filter(s => {
      const r = s.getBoundingClientRect();
      return r.width > 100 && r.height > 100 && r.left < 200 && r.right > 100;
    });
    const texts = vis.length ? [...vis[0].querySelectorAll('text')].slice(0,3).map(t=>t.textContent) : [];
    // 顶部标题
    const all = [...root.querySelectorAll('div')].filter(e => e.children.length===0).map(e=>(e.textContent||'').trim());
    return JSON.stringify({
      scrollLeft: sc ? sc.scrollLeft : null,
      visibleSvgCount: vis.length,
      axisTexts: texts,
      names: all.filter(t => /阿里|平安|腾讯|茅台/.test(t)).slice(0, 8),
    });
  })()`,
  returnByValue: true,
});
console.log('AFTER', after.result?.result?.value);

const shot = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync('.tmp-ls-switch.png', Buffer.from(shot.result.data, 'base64'));

console.log('saved');
ws.close();
proc.kill();
process.exit(0);
