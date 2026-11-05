// 定点验证：底部列表文字模糊 —— 是否因字号 13px 引起？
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
    '--remote-debugging-port=9421',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9421/json/list')).json();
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

/** 找到横向 ScrollView 内的第一个 13px 中文叶子 */
const LOCATE = `(() => {
  const all = [...document.querySelectorAll('div')];
  const el = all.find(e => {
    if (e.children.length) return false;
    const t = (e.textContent||'').trim();
    if (!/[\\u4e00-\\u9fa5]/.test(t)) return false;
    if (getComputedStyle(e).fontSize !== '13px') return false;
    // 必须位于横向 ScrollView 内
    let p = e, inScroller = false;
    while (p) { const cs = getComputedStyle(p); if (cs.overflowX === 'auto') { inScroller = true; break; } p = p.parentElement; }
    return inScroller;
  });
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return JSON.stringify({ x: r.x, y: r.y, w: r.width, h: r.height, t: el.textContent.trim() });
})()`;

const loc = await send('Runtime.evaluate({ expression: LOCATE, returnByValue: true })');
console.log('locate:', loc.result?.result?.value);

const shot = async (f) => {
  const s = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(f, Buffer.from(s.result.data, 'base64'));
  console.log('saved', f);
};

await shot('.tmp-fs-0.png');

// 变体 A：字号 13 -> 16
await send('Runtime.evaluate', {
  expression: `(() => {
    let n = 0;
    for (const el of document.querySelectorAll('*')) {
      if (el.children.length === 0 && getComputedStyle(el).fontSize === '13px') { el.style.fontSize = '16px'; n++; }
    }
    return n;
  })()`,
});
await new Promise((r) => setTimeout(r, 1200));
await shot('.tmp-fs-16.png');

// 变体 B：在滚动层外复制同样文本（16px 基准）
await send('Runtime.evaluate', {
  expression: `(() => {
    // 把滚动层里的 13px 文本克隆到页面顶层（无滚动层、无旋转? 仍在旋转层内）
    const all = [...document.querySelectorAll('div')];
    const el = all.find(e => e.children.length === 0 && getComputedStyle(el).fontSize === '13px' && /[\\u4e00-\\u9fa5]/.test(e.textContent||''));
    if (!el) return 'nf';
    const holder = document.createElement('div');
    holder.style.cssText = 'position:absolute;left:120px;top:120px;background:#fff;z-index:9999;';
    const c = el.cloneNode(true);
    c.style.cssText = 'font-size:13px;font-weight:600;color:#111;white-space:nowrap;';
    holder.appendChild(c);
    document.body.appendChild(holder);
    return 'ok';
  })()`,
});
await new Promise((r) => setTimeout(r, 1200));
await shot('.tmp-fs-clone.png');

ws.close();
proc.kill();
process.exit(0);
