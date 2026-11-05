// 检查指数卡上是否真的挂上了 PanResponder 的 responder props
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--no-sandbox',
    '--remote-debugging-port=9384',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2200));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9384/json/list')).json();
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

const probe = await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Market"]') || document.body;
    const el = [...root.querySelectorAll('div')].find(e => {
      const t = (e.textContent||'');
      const r = e.getBoundingClientRect();
      return t.includes('上证指数') && e.children.length <= 3 && r.width > 80 && r.width < 200 && r.height > 60;
    });
    if (!el) return JSON.stringify({ err: 'nf' });
    // 向上找带 responder props 的祖先
    const chain = [];
    let p = el;
    for (let i = 0; i < 8 && p; i++) {
      const ownKeys = Object.keys(p);
      const rp = ownKeys.find(k => k.startsWith('__reactProps'));
      let handlers = [];
      if (rp) {
        const props = p[rp];
        handlers = Object.keys(props);
      }
      const r = p.getBoundingClientRect();
      chain.push({
        i, cls: (p.className||'').toString().slice(0,45),
        w: Math.round(r.width), h: Math.round(r.height),
        ownKeys: ownKeys.filter(k => k.startsWith('__react')).slice(0,4),
        propKeys: handlers.filter(k => /espond|drag|ointer/i.test(k)).slice(0, 10),
      });
      p = p.parentElement;
    }
    return JSON.stringify(chain, null, 1);
  })()`,
  returnByValue: true,
});
console.log(probe.result?.result?.value);

console.log('saved');
ws.close();
proc.kill();
process.exit(0);
