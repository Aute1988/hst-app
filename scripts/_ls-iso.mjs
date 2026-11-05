// 决定性验证：把「旋转层」与「滚动容器」两个因素拆开
//  REF-A: body 顶层（无旋转、无滚动）      13px/600
//  REF-B: 旋转层内、非滚动容器               13px/600
//  REF-C: 非旋转层内、滚动容器内             13px/600
//  ORIG : 旋转层 + 滚动容器（现状）           13px/600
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
    '--remote-debugging-port=9429',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9429/json/list')).json();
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

const setup = await send('Runtime.evaluate', {
  expression: `(() => {
    const all = [...document.querySelectorAll('div')];
    const orig = all.find(e => {
      if (e.children.length) return false;
      const t = (e.textContent||'').trim();
      if (t.length < 2 || t.length > 8) return false;
      if (!/[一-龥]/.test(t)) return false;
      if (getComputedStyle(e).fontSize !== '13px') return false;
      const r = e.getBoundingClientRect();
      return r.width > 4 && r.height > 4;
    });
    if (!orig) return 'nf';
    orig.setAttribute('data-probe','1');
    const ro = orig.getBoundingClientRect();

    // 找旋转层（含 matrix(0,1,-1,0,0,0) 的祖先）
    let rot = null, sc = null, p = orig;
    while (p) {
      const cs = getComputedStyle(p);
      if (!rot && cs.transform && cs.transform.startsWith('matrix(0, 1')) rot = p;
      if (!sc && cs.overflowX === 'auto') sc = p;
      p = p.parentElement;
    }
    if (!rot || !sc) return 'nf2';

    const mk = (host, key, txt) => {
      const d = document.createElement('div');
      d.setAttribute('data-ref', key);
      d.style.cssText = 'position:absolute;left:8px;top:8px;background:#fff;color:#111;font-size:13px;font-weight:600;white-space:nowrap;line-height:1.2;';
      d.textContent = txt;
      host.appendChild(d);
      const rr = d.getBoundingClientRect();
      return { x: rr.x, y: rr.y, w: rr.width, h: rr.height };
    };

    // REF-B：旋转层内、非滚动容器（插到 rot 的另一个子层）
    const bHost = document.createElement('div');
    bHost.style.cssText = 'position:absolute;left:0;top:200px;width:300px;height:40px;background:#fff;';
    rot.appendChild(bHost);
    const refB = mk(bHost, 'B', '宁德时代');

    // REF-C：非旋转层内、滚动容器内（在 sc 里加一个绝对定位子块，但滚动层本身不旋转 -> 用 body 顶层新建滚动容器）
    const cHost = document.createElement('div');
    cHost.style.cssText = 'position:absolute;left:150px;top:400px;width:300px;height:60px;overflow:auto;background:#fff;';
    document.body.appendChild(cHost);
    const inner = document.createElement('div');
    inner.style.cssText = 'width:600px;height:40px;position:relative;';
    cHost.appendChild(inner);
    const refC = mk(inner, 'C', '宁德时代');

    // REF-A：body 顶层
    const aHost = document.createElement('div');
    aHost.style.cssText = 'position:absolute;left:150px;top:60px;width:300px;height:40px;background:#fff;';
    document.body.appendChild(aHost);
    const refA = mk(aHost, 'A', '宁德时代');

    return JSON.stringify({
      orig: { x: ro.x, y: ro.y, w: ro.width, h: ro.height },
      refA, refB, refC,
    });
  })()`,
  returnByValue: true,
});
console.log(setup.result?.result?.value);

await new Promise((r) => setTimeout(r, 1500));
const s = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync('.tmp-iso.png', Buffer.from(s.result.data, 'base64'));
console.log('saved .tmp-iso.png');

ws.close();
proc.kill();
process.exit(0);
