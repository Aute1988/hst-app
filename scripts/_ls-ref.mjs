// 决定性验证：同样 13px 文字，在旋转层内 vs 旋转层外（body 顶层），谁更模糊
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
    '--remote-debugging-port=9425',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9425/json/list')).json();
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

/**
 * 在 body 顶层建一个**不旋转**的参照区：
 *  - REF-A：13px / 600（与列表同）
 *  - REF-B：16px / 700（与顶部同）
 * 同时把列表里的原元素位置记录下来。
 */
const setup = await send('Runtime.evaluate', {
  expression: `(() => {
    const all = [...document.querySelectorAll('div')];
    const el = all.find(e => {
      if (e.children.length) return false;
      const t = (e.textContent||'').trim();
      if (t.length < 2 || t.length > 8) return false;
      if (!/[一-龥]/.test(t)) return false;
      if (getComputedStyle(e).fontSize !== '13px') return false;
      const r = e.getBoundingClientRect();
      return r.width > 4 && r.height > 4;
    });
    if (!el) return 'nf';
    const r = el.getBoundingClientRect();
    el.setAttribute('data-probe','1');

    const mk = (txt, fs, fw, top) => {
      const d = document.createElement('div');
      d.setAttribute('data-ref', String(fs)+'-'+fw);
      d.style.cssText = 'position:absolute;left:150px;top:'+top+'px;background:#fff;color:#111;font-size:'+fs+'px;font-weight:'+fw+';white-space:nowrap;line-height:1.2;z-index:9999;';
      d.textContent = txt;
      document.body.appendChild(d);
      const rr = d.getBoundingClientRect();
      return { x: rr.x, y: rr.y, w: rr.width, h: rr.height };
    };
    const a = mk('宁德时代', 13, 600, 60);
    const b = mk('宁德时代', 16, 700, 140);

    return JSON.stringify({
      orig: { x: r.x, y: r.y, w: r.width, h: r.height, t: el.textContent.trim() },
      refA: a, refB: b,
    });
  })()`,
  returnByValue: true,
});
console.log(setup.result?.result?.value);

await new Promise((r) => setTimeout(r, 1500));
const s = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync('.tmp-ref.png', Buffer.from(s.result.data, 'base64'));
console.log('saved .tmp-ref.png');

ws.close();
proc.kill();
process.exit(0);
