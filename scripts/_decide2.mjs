// 决定性测试 v2 —— clip 用 CSS 像素（CDP 规范），输出为设备像素
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--no-sandbox',
    '--remote-debugging-port=9373',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2200));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9373/json/list')).json();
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

async function grab(name, selExpr) {
  const loc = await send('Runtime.evaluate', {
    expression: `(() => {
      const el = ${selExpr};
      if (!el) return JSON.stringify(null);
      const r = el.getBoundingClientRect();
      return JSON.stringify({ x: r.x, y: r.y, w: r.width, h: r.height });
    })()`,
    returnByValue: true,
  });
  const v = loc.result?.result?.value;
  if (!v || v === 'null') return console.log(name, 'nf');
  const o = JSON.parse(v);
  const clip = await send('Page.captureScreenshot', {
    format: 'png',
    clip: {
      x: o.x - 2,
      y: o.y - 2,
      width: o.w + 4,
      height: o.h + 4,
      scale: 1,
    },
  });
  fs.writeFileSync(`.tmp-q-${name}.png`, Buffer.from(clip.result.data, 'base64'));
  console.log(name, v);
}

const SEL = `document.querySelector('[data-testid="route-Landscape"] svg text')`;

await grab('0base', SEL);

// V1: 移除 47 个分页（把滚动内容宽度压到 1 页）
const v1 = await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Landscape"]');
    let wide = null;
    for (const el of root.querySelectorAll('div')) {
      if (!wide || el.offsetWidth > wide.offsetWidth) wide = el;
    }
    const pages = [...wide.children];
    pages.slice(1).forEach(p => p.remove());
    return JSON.stringify({ removed: pages.length - 1, w: wide.offsetWidth });
  })()`,
  returnByValue: true,
});
console.log('V1', v1.result?.result?.value);
await new Promise((r) => setTimeout(r, 1500));
await grab('1fewpages', SEL);

// V2: 克隆到 body
await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Landscape"]');
    const svg = root.querySelector('svg');
    const cs = getComputedStyle(svg);
    const c = svg.cloneNode(true);
    c.id = '__clone';
    c.style.cssText = 'position:absolute;left:20px;top:20px;width:' + cs.width +
      ';height:' + cs.height + ';background:#fff;z-index:9999';
    document.body.appendChild(c);
    return 'ok';
  })()`,
});
await new Promise((r) => setTimeout(r, 1200));
await grab('2clone', `document.querySelector('#__clone text')`);

console.log('saved');
ws.close();
proc.kill();
process.exit(0);
