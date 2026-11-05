// 决定性测试（修正测量框）：多个变量逐个排除
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--no-sandbox',
    '--remote-debugging-port=9372',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2200));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9372/json/list')).json();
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

// 定位第一个 text 的**设备像素**包围盒（含旋转）
async function grab(name) {
  const loc = await send('Runtime.evaluate', {
    expression: `(() => {
      const root = document.querySelector('[data-testid="route-Landscape"]');
      const svg = root.querySelector('svg');
      const t = svg.querySelector('text');
      if (!t) return JSON.stringify(null);
      const r = t.getBoundingClientRect();
      const dpr = window.devicePixelRatio;
      return JSON.stringify({
        x: Math.round(r.x*dpr), y: Math.round(r.y*dpr),
        w: Math.round(r.width*dpr), h: Math.round(r.height*dpr),
      });
    })()`,
    returnByValue: true,
  });
  const v = loc.result?.result?.value;
  if (!v || v === 'null') return console.log(name, 'nf');
  const o = JSON.parse(v);
  const clip = await send('Page.captureScreenshot', {
    format: 'png',
    clip: { x: o.x - 4, y: o.y - 4, width: o.w + 8, height: o.h + 8, scale: 1 },
  });
  fs.writeFileSync(`.tmp-z-${name}.png`, Buffer.from(clip.result.data, 'base64'));
  console.log(name, v);
}

await grab('0base');

// V1: 显式 font-family + text-rendering
await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Landscape"]');
    const svg = root.querySelector('svg');
    svg.setAttribute('text-rendering', 'geometricPrecision');
    svg.querySelectorAll('text').forEach(t => {
      t.setAttribute('font-family', 'Arial, sans-serif');
      t.style.textRendering = 'geometricPrecision';
    });
    return 'ok';
  })()`,
});
await new Promise((r) => setTimeout(r, 1200));
await grab('1fontfamily');

// V2: y 取整
await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Landscape"]');
    const svg = root.querySelector('svg');
    svg.querySelectorAll('text').forEach(t => {
      const y = parseFloat(t.getAttribute('y'));
      t.setAttribute('y', String(Math.round(y)));
    });
    return 'ok';
  })()`,
});
await new Promise((r) => setTimeout(r, 1200));
await grab('2inty');

// V3: 把滚动内容宽度压到 1 页（移除 47 个分页 div）
const v3 = await send('Runtime.evaluate', {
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
console.log('V3', v3.result?.result?.value);
await new Promise((r) => setTimeout(r, 1500));
await grab('3fewpages');

// V4: 把 SVG 克隆到 body（脱离所有 RN 包装）
await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Landscape"]');
    const svg = root.querySelector('svg');
    const cs = getComputedStyle(svg);
    const c = svg.cloneNode(true);
    c.id = '__clone';
    c.style.cssText = 'position:absolute;left:20px;top:20px;width:' + cs.width + ';height:' + cs.height +
      ';background:#fff;z-index:9999';
    document.body.appendChild(c);
    return 'ok';
  })()`,
});
await new Promise((r) => setTimeout(r, 1200));
const cl = await send('Runtime.evaluate', {
  expression: `(() => {
    const t = document.querySelector('#__clone text');
    if (!t) return JSON.stringify(null);
    const r = t.getBoundingClientRect();
    const dpr = devicePixelRatio;
    return JSON.stringify({ x: Math.round(r.x*dpr), y: Math.round(r.y*dpr), w: Math.round(r.width*dpr), h: Math.round(r.height*dpr) });
  })()`,
  returnByValue: true,
});
const cv = cl.result?.result?.value;
console.log('CLONE', cv);
if (cv && cv !== 'null') {
  const o = JSON.parse(cv);
  const clip = await send('Page.captureScreenshot', {
    format: 'png',
    clip: { x: o.x - 4, y: o.y - 4, width: o.w + 8, height: o.h + 8, scale: 1 },
  });
  fs.writeFileSync('.tmp-z-4clone.png', Buffer.from(clip.result.data, 'base64'));
}

console.log('saved');
ws.close();
proc.kill();
process.exit(0);
