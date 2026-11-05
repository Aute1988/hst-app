// A/B：横屏页底部「切换标的」文字 —— 移除 transform 后是否变清晰
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const URL_ = process.argv[2] || 'http://localhost:8082/?route=Landscape';
const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--remote-debugging-port=9402',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9402/json/list')).json();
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
    // 找含股票名的叶子节点（如 阿里巴巴-W / 贵州茅台）
    const names = ['阿里巴巴','贵州茅台','中国平安','腾讯控股','宁德时代','招商银行'];
    const hits = [];
    for (const el of all) {
      if (el.children.length) continue;
      const t = (el.textContent||'').trim();
      if (!names.some(n => t.includes(n))) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) continue;
      // 找带 transform 的祖先
      let p = el, tr = null;
      while (p && p !== document.body) {
        const cs = getComputedStyle(p);
        if (cs.transform && cs.transform !== 'none') { tr = { t: cs.transform.slice(0,40), tag: p.tagName, cls: (p.className||'').toString().slice(0,30), op: cs.opacity }; break; }
        p = p.parentElement;
      }
      hits.push({ txt: t, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), fs: getComputedStyle(el).fontSize, fw: getComputedStyle(el).fontWeight, trAncestor: tr, ownTransform: getComputedStyle(el).transform });
    }
    return JSON.stringify({ hits: hits.slice(0,10) }, null, 1);
  })()`,
  returnByValue: true,
});
console.log(probe.result?.result?.value);

// 基线截图
const s1 = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync('.tmp-ab-list-before.png', Buffer.from(s1.result.data, 'base64'));

// 去掉所有 transform（模拟「不用 ScalePressable」）
await send('Runtime.evaluate', {
  expression: `(() => {
    let n = 0;
    for (const el of document.querySelectorAll('*')) {
      const cs = getComputedStyle(el);
      if (cs.transform && cs.transform !== 'none') { el.style.transform = 'none'; n++; }
    }
    return n;
  })()`,
});
await new Promise((r) => setTimeout(r, 1200));
const s2 = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync('.tmp-ab-list-after.png', Buffer.from(s2.result.data, 'base64'));

ws.close();
proc.kill();
process.exit(0);
