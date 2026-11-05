/**
 * 探针 —— 输出 RN Web 某路由内**所有元素**的几何与计算样式（对齐 probe-tree.mjs 的输出格式）。
 *
 * 用法: node scripts/probe-rn.mjs <RN路由名> [主题] [RN URL]
 */
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROUTE = process.argv[2] ?? 'BlockTrade';
const THEME = process.argv[3] ?? 'white';
const RN_URL = process.argv[4] ?? 'http://localhost:8081';
const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
    '--remote-debugging-port=9362', '--window-size=390,844', 'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2500));
const targets = await (await fetch('http://127.0.0.1:9362/json/list')).json();
const page = targets.find((t) => t.type === 'page');
const { default: WS } = await import('ws');
const ws = new WS(page.webSocketDebuggerUrl);
let id = 0;
const pending = new Map();
function send(method, params = {}) {
  const msgId = ++id;
  ws.send(JSON.stringify({ id: msgId, method, params }));
  return new Promise((resolve) => pending.set(msgId, resolve));
}
ws.on('message', (raw) => {
  const m = JSON.parse(raw.toString());
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
});
await new Promise((r) => ws.on('open', r));
await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
async function evaluate(expression) {
  const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (res.result?.exceptionDetails) return { __err: res.result.exceptionDetails.exception?.description || 'unknown' };
  return res.result?.result?.value;
}

await send('Page.navigate', { url: `${RN_URL}/` });
await new Promise((r) => setTimeout(r, 4000));
await evaluate(`(() => {
  try {
    const cur = JSON.parse(localStorage.getItem('hst.app') || '{}');
    const state = cur.state || {};
    state.user = { ...(state.user || {}), logged: true, phone: '13800138000' };
    state.account = { ...(state.account || {}), opened: true };
    localStorage.setItem('hst.app', JSON.stringify({ state, version: cur.version || 0 }));
    localStorage.setItem('hst.theme', JSON.stringify({ name: ${JSON.stringify(THEME)}, riseFall: 'redUp', fontSizeLevel: 'normal' }));
  } catch(e) {}
  return 'ok';
})()`);
await send('Page.navigate', { url: `${RN_URL}/?audit=1&route=${encodeURIComponent(ROUTE)}` });
await new Promise((r) => setTimeout(r, 9000));

const raw = await evaluate(`(() => {
  const root = document.querySelector('[data-testid="route-${ROUTE}"]');
  if (!root) return null;
  const scs = [...root.querySelectorAll('*')].filter(e => getComputedStyle(e).overflowY === 'auto');
  const sc = scs[scs.length - 1] || root;
  const rr = sc.getBoundingClientRect();
  const out = [];
  const walk = (el, depth) => {
    for (const c of el.children) {
      if (['SCRIPT','STYLE','LINK','META','TITLE','HEAD','NOSCRIPT'].includes(c.tagName)) continue;
      const cs = getComputedStyle(c);
      const r = c.getBoundingClientRect();
      out.push({
        d: depth,
        sel: c.tagName.toLowerCase() + (c.className ? '.' + String(c.className).trim().replace(/\\s+/g,'.').slice(0,40) : ''),
        x: +(r.x - rr.x).toFixed(1), y: +(r.y - rr.y).toFixed(1),
        w: +r.width.toFixed(1), h: +r.height.toFixed(1),
        fs: cs.fontSize, lh: cs.lineHeight, fw: cs.fontWeight,
        mt: cs.marginTop, mb: cs.marginBottom, pt: cs.paddingTop, pb: cs.paddingBottom,
        disp: cs.display,
        text: (c.textContent||'').replace(/\\s+/g,' ').trim().slice(0,30),
      });
      if (depth < 6) walk(c, depth + 1);
    }
  };
  walk(sc, 0);
  return JSON.stringify(out, null, 0).replace(/\\},\\{/g, '}\\n{');
})()`);
console.log(raw);
ws.close();
proc.kill();
