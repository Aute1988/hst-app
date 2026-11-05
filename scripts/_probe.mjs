/**
 * 量测原型页面中任意表达式的结果（数组 / 对象）。
 * 用法: node scripts/_probe.mjs <FnName> "<expr>" [theme]
 *   expr 里用 `return` 直接返回值即可（会被包成函数体）。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FN = process.argv[2];
const EXPR = process.argv[3] && process.argv[3].startsWith('@')
  ? fs.readFileSync(process.argv[3].slice(1), 'utf8')
  : (process.argv[3] ?? 'return null');
const THEME = process.argv[4] ?? 'white';
const PROTO_JS = process.argv[5] ?? '';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--hide-scrollbars',
    '--remote-debugging-port=9348',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9348/json/list')).json();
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
await send('Page.navigate', { url: `file:///${ROOT.replace(/\\/g, '/')}/index.html` });
await new Promise((r) => setTimeout(r, 2200));

const res = await send('Runtime.evaluate', {
  expression: `(() => {
  const app = document.getElementById('app');
  app.dataset.theme = ${JSON.stringify(THEME)};
  document.documentElement.style.setProperty('--z','1');
  try { REFRESH = false; } catch(e) {}
  try {
    localStorage.setItem('hst_logged','1');
    localStorage.setItem('hst_opened','1');
    S.logged = true; S.opened = true; S.phone = '13800138000';
  } catch(e) {}
  try { F[${JSON.stringify(FN)}](); } catch(e) { return 'ERR:'+e.message; }
  ${PROTO_JS ? `try { ${PROTO_JS} } catch(e) {}` : ''}
  const subs = document.querySelectorAll('#app .sub');
  const last = subs[subs.length-1];
  const root = last.querySelector('.fbody') || last;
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
