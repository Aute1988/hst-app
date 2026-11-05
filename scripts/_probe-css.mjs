/**
 * 临时探针：在原型运行期查询指定选择器的 computed style。
 *
 * 用法: node scripts/_probe-css.mjs <选择器> [属性,属性...]
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SEL = process.argv[2];
const PROPS = (process.argv[3] ?? 'fontWeight,fontSize,color,letterSpacing,textAlign,lineHeight').split(',');

const chrome = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const proc = spawn(
  chrome,
  ['--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
   '--remote-debugging-port=9360', '--window-size=390,844', 'about:blank'],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2500));
const targets = await (await fetch('http://127.0.0.1:9360/json/list')).json();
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
  if (res.result?.exceptionDetails) return { __err: res.result.exceptionDetails.text };
  return res.result?.result?.value;
}

await send('Page.navigate', { url: `file:///${ROOT.replace(/\\/g, '/')}/index.html` });
await new Promise((r) => setTimeout(r, 2200));
const setup = await evaluate(`(() => {
  const app = document.getElementById('app');
  app.dataset.theme = 'white';
  document.documentElement.style.setProperty('--z', '1');
  try {
    REFRESH = false;
    localStorage.setItem('hst_logged', '1');
    localStorage.setItem('hst_opened', '1');
    S.logged = true; S.opened = true;
  } catch(e) {}
  try { ${process.argv[4] ?? "F['数仓分析']();"} } catch(e) { return 'ERR:'+e.message; }
  return 'ok';
})()`);
await new Promise((r) => setTimeout(r, 600));

const out = await evaluate(`(() => {
  const els = [...document.querySelectorAll(${JSON.stringify(SEL)})].slice(0, 12);
  const PROPS = ${JSON.stringify(PROPS)};
  return JSON.stringify(els.map((el) => {
    const cs = getComputedStyle(el);
    const o = { tag: el.tagName, cls: el.className, txt: (el.textContent||'').slice(0,20) };
    for (const p of PROPS) o[p] = cs[p];
    return o;
  }), null, 1);
})()`);
console.log('setup:', setup);
console.log(out);
ws.close();
proc.kill();
process.exit(0);
