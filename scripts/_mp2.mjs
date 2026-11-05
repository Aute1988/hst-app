// 测量原型页面 DOM 几何 / 计算样式（表达式从文件读取，避免 shell 转义）
// 用法: node scripts/_mp2.mjs <FnName> <exprFile> [theme]
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FN = process.argv[2];
const EXPR = fs.readFileSync(process.argv[3], 'utf8');
const THEME = process.argv[4] ?? 'white';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--hide-scrollbars',
    '--remote-debugging-port=9349',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9349/json/list')).json();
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
  try { localStorage.setItem('hst_logged','1'); localStorage.setItem('hst_opened','1'); S.logged=true; S.opened=true; } catch(e) {}
  try { F[${JSON.stringify(FN)}](); } catch(e) { return 'ERR:'+e.message; }
  const subs = document.querySelectorAll('#app .sub');
  const last = subs[subs.length-1];
  const root = last.querySelector('.fbody') || last;
  const base = root.getBoundingClientRect();
  const M = (el, props) => {
    if (!el) return null;
    const cs = getComputedStyle(el);
    const o = {};
    for (const p of props) o[p] = cs[p];
    const r = el.getBoundingClientRect();
    o._rect = { x:+(r.x-base.x).toFixed(2), y:+(r.y-base.y).toFixed(2), w:+r.width.toFixed(2), h:+r.height.toFixed(2) };
    return o;
  };
  const out = {};
  ${EXPR}
  return JSON.stringify(out, null, 1);
})()`,
  returnByValue: true,
});
const v = res.result?.result?.value;
const OUT = process.argv[5];
if (OUT) {
  fs.writeFileSync(OUT, typeof v === 'string' ? v : JSON.stringify(res.result, null, 1), 'utf8');
  console.log('written ' + OUT);
} else {
  console.log(typeof v === 'string' ? v : JSON.stringify(res.result, null, 1));
}
ws.close();
proc.kill();
process.exit(0);
