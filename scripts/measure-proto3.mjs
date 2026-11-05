/**
 * 实测原型**运行期**指定选择器的最终计算样式。
 *
 * 用法: node scripts/measure-proto3.mjs <FnName> <outFile> [theme]
 *   例: node scripts/measure-proto3.mjs 新股IPO .tmp-m.json white
 *
 * 与 proto-page.mjs 的区别：可指定选择器 + 属性清单，
 * 只输出需要的关键值（审计用）。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const FN = process.argv[2];
const OUT = process.argv[3] ?? '.tmp-measure.json';
const THEME = process.argv[4] ?? 'white';
/** 选择器 / 属性可来自文件（避免 shell 引号转义地狱） */
const SELS = process.argv[5] && process.argv[5].endsWith('.json')
  ? JSON.parse(fs.readFileSync(process.argv[5], 'utf8'))
  : process.argv[5]
    ? JSON.parse(process.argv[5])
    : null;
const PROPS = process.argv[6] && process.argv[6].endsWith('.json')
  ? JSON.parse(fs.readFileSync(process.argv[6], 'utf8'))
  : process.argv[6]
    ? JSON.parse(process.argv[6])
    : [
      'display',
      'padding',
      'margin',
      'width',
      'height',
      'border-radius',
      'border',
      'box-shadow',
      'background-color',
      'font-size',
      'font-weight',
      'color',
      'letter-spacing',
      'opacity',
      'text-align',
      'flex-direction',
      'align-items',
      'justify-content',
      'gap',
      'grid-template-columns',
      'line-height',
      'min-width',
      'overflow',
    ];
const PORT = 9345;

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--hide-scrollbars',
    `--remote-debugging-port=${PORT}`,
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);

await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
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
await send('Page.navigate', {
  url: `file:///D:/Users/Administrator/Desktop/hst/index.html`,
});
await new Promise((r) => setTimeout(r, 2200));

const extract = `(() => {
  const app = document.getElementById('app');
  app.dataset.theme = ${JSON.stringify(THEME)};
  const FN = ${JSON.stringify(FN)};
  if (typeof F[FN] === 'function') { try { F[FN](); } catch(e) { return 'ERR:' + e.message; } }
  const PROPS = ${JSON.stringify(PROPS)};
  const SELS = ${JSON.stringify(SELS)};
  const pick = (el) => {
    if (!el) return null;
    const c = getComputedStyle(el);
    const o = {};
    for (const p of PROPS) o[p] = c.getPropertyValue(p);
    return o;
  };
  const out = {};
  const list = SELS || Array.from(new Set(
    Array.from(document.querySelectorAll('#app *'))
      .map((e) => (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\\s+/).join('.') : e.tagName.toLowerCase()))
  )).slice(0, 400);
  for (const s of list) {
    const el = document.querySelector(s);
    out[s] = { text: el ? (el.textContent || '').trim().slice(0, 60) : null, style: pick(el) };
  }
  return JSON.stringify(out, null, 1);
})()`;

const res = await send('Runtime.evaluate', {
  expression: extract,
  returnByValue: true,
});
const v = res.result?.result?.value;
if (typeof v === 'string' && v.startsWith('ERR:')) {
  console.log(v);
} else {
  fs.writeFileSync(OUT, v ?? 'null', 'utf8');
  console.log(`-> ${OUT}`);
}

ws.close();
proc.kill();
process.exit(0);
