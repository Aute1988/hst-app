// 决定性测试：在真实应用内对比多种修复方案的文字锐度
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--no-sandbox',
    '--remote-debugging-port=9368',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2200));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9368/json/list')).json();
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

// 找旋转容器 & svg 宿主
const info = await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Landscape"]');
    const svg = root.querySelector('svg');
    const t = svg.querySelector('text');
    // svg 的宿主（未旋转坐标系）
    const host = svg.parentElement;
    const tcs = getComputedStyle(t);
    // 第一个 text 的 svg 用户坐标
    return JSON.stringify({
      txt: t.textContent,
      x: t.getAttribute('x'), y: t.getAttribute('y'),
      fill: tcs.fill, fs: tcs.fontSize,
      hostCls: host.className,
    });
  })()`,
  returnByValue: true,
});
console.log('INFO', info.result?.result?.value);

async function grab(name) {
  const loc = await send('Runtime.evaluate', {
    expression: `(() => {
      const root = document.querySelector('[data-testid="route-Landscape"]');
      const svg = root.querySelector('svg');
      const t = svg.querySelector('text');
      if (!t) return JSON.stringify(null);
      const r = t.getBoundingClientRect();
      return JSON.stringify({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) });
    })()`,
    returnByValue: true,
  });
  const v = loc.result?.result?.value;
  if (!v || v === 'null') return console.log(name, 'no text');
  const o = JSON.parse(v);
  const clip = await send('Page.captureScreenshot', {
    format: 'png',
    clip: { x: o.x - 3, y: o.y - 3, width: o.w + 6, height: o.h + 6, scale: 4 },
  });
  fs.writeFileSync(`.tmp-v-${name}.png`, Buffer.from(clip.result.data, 'base64'));
  console.log(name, v);
}

await grab('0baseline');

// V1: 移除 -webkit-overflow-scrolling: touch
await send('Runtime.evaluate', {
  expression: `(() => {
    let n = 0;
    document.querySelectorAll('*').forEach(e => {
      const c = getComputedStyle(e);
      if (c.webkitOverflowScrolling === 'touch') { e.style.webkitOverflowScrolling = 'auto'; n++; }
    });
    return n;
  })()`,
});
await new Promise((r) => setTimeout(r, 1200));
await grab('1noOverscroll');

// V2: 旋转容器加 will-change:transform
await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Landscape"]');
    let rot = null;
    for (const e of root.querySelectorAll('div')) {
      const t = getComputedStyle(e).transform;
      if (t && t.startsWith('matrix(0')) { rot = e; break; }
    }
    if (rot) rot.style.willChange = 'transform';
    return rot ? 'ok' : 'nf';
  })()`,
});
await new Promise((r) => setTimeout(r, 1200));
await grab('2willChange');

// V3: SVG text -> 原生 div 文本（放在 svg 的宿主里）
const inj = await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Landscape"]');
    const svg = root.querySelector('svg');
    const t = svg.querySelector('text');
    const host = svg.parentElement;
    const x = parseFloat(t.getAttribute('x'));
    const y = parseFloat(t.getAttribute('y'));
    const cs = getComputedStyle(t);
    const d = document.createElement('div');
    d.id = '__probe';
    d.style.cssText = 'position:absolute;z-index:99;left:' + x + 'px;top:' + (y - 11) +
      'px;font-size:' + cs.fontSize + ';color:' + cs.fill + ';white-space:nowrap;line-height:1';
    d.textContent = t.textContent;
    host.appendChild(d);
    t.remove();
    return 'ok';
  })()`,
  returnByValue: true,
});
console.log('INJ', inj.result?.result?.value);
await new Promise((r) => setTimeout(r, 1200));

// 找到 probe 的位置并截图
const ploc = await send('Runtime.evaluate', {
  expression: `(() => {
    const d = document.getElementById('__probe');
    if (!d) return JSON.stringify(null);
    const r = d.getBoundingClientRect();
    return JSON.stringify({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) });
  })()`,
  returnByValue: true,
});
const pv = ploc.result?.result?.value;
console.log('PROBE', pv);
if (pv && pv !== 'null') {
  const o = JSON.parse(pv);
  const clip = await send('Page.captureScreenshot', {
    format: 'png',
    clip: { x: o.x - 3, y: o.y - 3, width: o.w + 6, height: o.h + 6, scale: 4 },
  });
  fs.writeFileSync('.tmp-v-3native.png', Buffer.from(clip.result.data, 'base64'));
}

console.log('saved');
ws.close();
proc.kill();
process.exit(0);
