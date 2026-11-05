/**
 * 探针 —— 输出原型某功能页的视觉盒（含 tag/class）与 RN 侧结构，便于定位差异。
 *
 * 用法: node scripts/probe-box.mjs <原型Fn名> [主题]
 */
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FN = process.argv[2] ?? '大宗交易';
const THEME = process.argv[3] ?? 'white';
const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--hide-scrollbars',
    '--remote-debugging-port=9360',
    '--window-size=390,844',
    'about:blank',
  ],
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
async function evaluate(expression) {
  const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (res.result?.exceptionDetails) {
    return { __err: res.result.exceptionDetails.exception?.description || 'unknown' };
  }
  return res.result?.result?.value;
}

await send('Page.navigate', { url: `file:///${ROOT.replace(/\\/g, '/')}/index.html` });
await new Promise((r) => setTimeout(r, 2200));
await evaluate(`(() => {
  const app = document.getElementById('app');
  app.dataset.theme = ${JSON.stringify(THEME)};
  document.documentElement.style.setProperty('--z','1');
  try { REFRESH = false; } catch(e) {}
  try {
    localStorage.setItem('hst_logged','1');
    localStorage.setItem('hst_opened','1');
    localStorage.setItem('hst_phone','13800138000');
    S.logged = true; S.opened = true; S.phone = '13800138000';
  } catch(e) {}
  try { F[${JSON.stringify(FN)}](); } catch(e) { return 'ERR:'+e.message; }
  return 'ok';
})()`);
await new Promise((r) => setTimeout(r, 600));

const raw = await evaluate(`(() => {
  const subs = document.querySelectorAll('#app .sub');
  if (!subs.length) return null;
  const last = subs[subs.length - 1];
  const root = last.querySelector('.fbody') || last;
  const rr = root.getBoundingClientRect();
  const out = [];
  const walk = (el) => {
    for (const c of el.children) {
      if (['SCRIPT','STYLE','LINK','META','TITLE','HEAD','NOSCRIPT'].includes(c.tagName)) continue;
      const cs = getComputedStyle(c);
      const hasBg = cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)';
      const bw = [cs.borderTopWidth, cs.borderBottomWidth, cs.borderLeftWidth, cs.borderRightWidth];
      const hasBorder = bw.some((w) => parseFloat(w) > 0);
      const hasShadow = cs.boxShadow && cs.boxShadow !== 'none';
      if (hasBg || hasBorder || hasShadow) {
        const r = c.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          out.push({
            sel: c.tagName + '.' + (c.className||'') ,
            x: +(r.x - rr.x).toFixed(1), y: +(r.y - rr.y).toFixed(1),
            w: +r.width.toFixed(1), h: +r.height.toFixed(1),
            rad: cs.borderRadius, bg: cs.backgroundColor,
            border: hasBorder ? cs.border : 'none',
            shadow: cs.boxShadow,
            text: (c.textContent||'').replace(/\\s+/g,' ').trim().slice(0,40),
          });
        }
      }
      walk(c);
    }
  };
  walk(root);
  return JSON.stringify(out, null, 1);
})()`);
console.log(raw);
ws.close();
proc.kill();
