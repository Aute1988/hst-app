// 定点验证：横屏页三种文字的锐度对比 —— 纵轴价格(11px) / 底部列表名(13px) / 顶部名称(16px)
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
    '--remote-debugging-port=9428',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9428/json/list')).json();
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

const probe = await send('Runtime.evaluate', {
  expression: `(() => {
    const all = [...document.querySelectorAll('div')];
    const pick = (pred) => {
      const el = all.find(e => {
        if (e.children.length) return false;
        const r = e.getBoundingClientRect();
        if (r.width < 4 || r.height < 4) return false;
        return pred(e, getComputedStyle(e), r);
      });
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { t: (el.textContent||'').trim().slice(0,12), x: r.x, y: r.y, w: r.width, h: r.height, fs: getComputedStyle(el).fontSize, fw: getComputedStyle(el).fontWeight };
    };
    const axis = pick((e,cs,r) => cs.fontSize === '11px' && /^\\d+\\.\\d+$/.test((e.textContent||'').trim()));
    const list = pick((e,cs,r) => cs.fontSize === '13px' && /[一-龥]/.test(e.textContent||''));
    const top  = pick((e,cs,r) => cs.fontSize === '16px' && /[一-龥]/.test(e.textContent||''));
    const inScroller = (node) => {
      if (!node) return null;
      return 'n/a';
    };
    return JSON.stringify({ axis, list, top });
  })()`,
  returnByValue: true,
});
console.log(probe.result?.result?.value);

const s = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync('.tmp-3text.png', Buffer.from(s.result.data, 'base64'));

ws.close();
proc.kill();
process.exit(0);
