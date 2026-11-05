// 决定性测试 v3 —— 正确坐标空间（clip 用 CSS px），逐一排除变量
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--no-sandbox',
    '--remote-debugging-port=9374',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2200));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9374/json/list')).json();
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

const SEL = `document.querySelector('[data-testid="route-Landscape"] svg text')`;

async function grab(name) {
  const loc = await send('Runtime.evaluate', {
    expression: `(() => {
      const el = ${SEL};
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
    clip: { x: o.x - 2, y: o.y - 2, width: o.w + 4, height: o.h + 4, scale: 1 },
  });
  fs.writeFileSync(`.tmp-f-${name}.png`, Buffer.from(clip.result.data, 'base64'));
  console.log(name, v);
}

await grab('0base');

// V1: -webkit-overflow-scrolling: touch -> auto
const v1 = await send('Runtime.evaluate', {
  expression: `(() => {
    let n = 0;
    document.querySelectorAll('*').forEach(e => {
      if (getComputedStyle(e).webkitOverflowScrolling === 'touch') {
        e.style.webkitOverflowScrolling = 'auto';
        n++;
      }
    });
    return n;
  })()`,
  returnByValue: true,
});
console.log('V1 noOverscroll count=', v1.result?.result?.value);
await new Promise((r) => setTimeout(r, 1500));
await grab('1noOverscroll');

// V2: 关闭滚动容器的 transform / will-change
await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Landscape"]');
    let rot = null;
    for (const e of root.querySelectorAll('div')) {
      const t = getComputedStyle(e).transform;
      if (t && t.startsWith('matrix(0')) { rot = e; break; }
    }
    if (rot) { rot.style.willChange = 'auto'; }
    return rot ? 'ok' : 'nf';
  })()`,
});
await new Promise((r) => setTimeout(r, 1200));
await grab('2noWillChange');

// V3: 让滚动内容只有 1 页
await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Landscape"]');
    let wide = null;
    for (const el of root.querySelectorAll('div')) {
      if (!wide || el.offsetWidth > wide.offsetWidth) wide = el;
    }
    [...wide.children].slice(1).forEach(p => p.remove());
    return wide.offsetWidth;
  })()`,
});
await new Promise((r) => setTimeout(r, 1500));
await grab('3fewpages');

// V4: SVG 克隆到 body（完全脱离 RN 链）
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
const cl = await send('Runtime.evaluate', {
  expression: `(() => {
    const t = document.querySelector('#__clone text');
    if (!t) return JSON.stringify(null);
    const r = t.getBoundingClientRect();
    return JSON.stringify({ x: r.x, y: r.y, w: r.width, h: r.height });
  })()`,
  returnByValue: true,
});
const cv = cl.result?.result?.value;
console.log('CLONE', cv);
if (cv && cv !== 'null') {
  const o = JSON.parse(cv);
  const clip = await send('Page.captureScreenshot', {
    format: 'png',
    clip: { x: o.x - 2, y: o.y - 2, width: o.w + 4, height: o.h + 4, scale: 1 },
  });
  fs.writeFileSync('.tmp-f-4clone.png', Buffer.from(clip.result.data, 'base64'));
}

console.log('saved');
ws.close();
proc.kill();
process.exit(0);
