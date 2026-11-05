// dump 横屏页底部「切换标的」文字的 DOM 祖先链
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
    '--remote-debugging-port=9414',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9414/json/list')).json();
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

const r = await send('Runtime.evaluate', {
  expression: `(() => {
    const all = [...document.querySelectorAll('div')];
    const names = ['阿里巴巴','贵州茅台','中国平安','宁德时代'];
    const el = all.find(e => {
      if (e.children.length) return false;
      const t = (e.textContent||'').trim();
      if (!names.some(n => t.includes(n))) return false;
      return getComputedStyle(e).fontSize === '13px';
    });
    if (!el) return 'not found';
    const chain = [];
    let p = el;
    for (let i = 0; i < 10 && p; i++) {
      const cs = getComputedStyle(p);
      const rc = p.getBoundingClientRect();
      chain.push({
        i,
        tag: p.tagName,
        cls: (p.className||'').toString().slice(0,60),
        txt: (p.textContent||'').trim().slice(0,16),
        transform: cs.transform,
        willChange: cs.willChange,
        opacity: cs.opacity,
        overflow: cs.overflow,
        filter: cs.filter,
        backfaceVisibility: cs.backfaceVisibility,
        fontSize: cs.fontSize,
        fontWeight: cs.fontWeight,
        letterSpacing: cs.letterSpacing,
        webkitFontSmoothing: cs.webkitFontSmoothing || '',
        textRendering: cs.textRendering,
        rect: [Math.round(rc.x), Math.round(rc.y), Math.round(rc.width), Math.round(rc.height)],
      });
      p = p.parentElement;
    }
    return JSON.stringify(chain, null, 1);
  })()`,
  returnByValue: true,
});
console.log(r.result?.result?.value);

ws.close();
proc.kill();
process.exit(0);
