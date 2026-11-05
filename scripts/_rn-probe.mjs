/**
 * 量测 RN Web 页面中任意表达式的结果。
 * 用法: node scripts/_rn-probe.mjs <route> "<expr>" [theme] [rnUrl]
 *   expr 会被包成函数体，root = route-X 的滚动内容区。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROUTE = process.argv[2];
const EXPR = process.argv[3] && process.argv[3].startsWith('@')
  ? fs.readFileSync(process.argv[3].slice(1), 'utf8')
  : (process.argv[3] ?? 'return null');
const THEME = process.argv[4] ?? 'white';
const RN_URL = process.argv[5] ?? 'http://localhost:8081';
const RN_JS = process.argv[6] ?? '';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--hide-scrollbars',
    '--remote-debugging-port=9347',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9347/json/list')).json();
const page = targets.find((t) => t.type === 'page');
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

await send('Page.navigate', { url: `${RN_URL}/` });
await new Promise((res) => setTimeout(res, 3500));
await send('Runtime.evaluate', {
  expression: `(() => {
  try {
    const cur = JSON.parse(localStorage.getItem('hst.app') || '{}');
    const state = cur.state || {};
    state.user = { ...(state.user || {}), logged: true, phone: '13800138000' };
    state.account = { ...(state.account || {}), opened: true };
    localStorage.setItem('hst.app', JSON.stringify({ state, version: cur.version || 0 }));
    localStorage.setItem('hst.theme', JSON.stringify({ name: ${JSON.stringify(THEME)}, riseFall: 'redUp', fontSizeLevel: 'normal' }));
  } catch(e) {}
  return 'ok';
})()`,
});
await send('Page.navigate', {
  url: `${RN_URL}/?audit=1&route=${encodeURIComponent(ROUTE)}`,
});
await new Promise((res) => setTimeout(res, 9000));
await send('Runtime.evaluate', {
  expression: `(() => { try { if (window.__hstSetAuditFreeze) window.__hstSetAuditFreeze(true); } catch(e) {} return 'ok'; })()`,
});
if (RN_JS) {
  await send('Runtime.evaluate', {
    expression: `(() => { try { ${RN_JS} } catch(e) {} return 'ok'; })()`,
  });
  await new Promise((res) => setTimeout(res, 1200));
}

const res = await send('Runtime.evaluate', {
  expression: `(() => {
  const rootEl = document.querySelector('[data-testid="route-${ROUTE}"]');
  if (!rootEl) return 'NO ROOT';
  const sc = [...rootEl.querySelectorAll('*')].find((e) => getComputedStyle(e).overflowY === 'auto');
  const root = sc || rootEl;
  const rr = root.getBoundingClientRect();
  const M = (el, props) => {
    if (!el) return null;
    const cs = getComputedStyle(el);
    const o = {};
    for (const p of props) o[p] = cs[p];
    const r = el.getBoundingClientRect();
    o._rect = { x:+(r.x-rr.x).toFixed(2), y:+(r.y-rr.y).toFixed(2), w:+r.width.toFixed(2), h:+r.height.toFixed(2) };
    return o;
  };
  const out = (() => { ${EXPR} })();
  return JSON.stringify(out, null, 1);
})()`,
  returnByValue: true,
});
const v = res.result?.result?.value;
console.log(typeof v === 'string' ? v : JSON.stringify(res.result, null, 1));
ws.close();
proc.kill();
process.exit(0);
