// 精确核对三个市场宫格的标签顺序（避免编码问题，直接写文件）
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const PORT = 8977;
const BASE = `http://localhost:${PORT}`;
const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(chrome, [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  '--remote-debugging-port=9366', '--window-size=390,844', 'about:blank',
]);
await new Promise((r) => setTimeout(r, 2500));
const targets = await (await fetch('http://127.0.0.1:9366/json/list')).json();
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

const PAGES = [
  ['CN', '组件/市场/05_A股·A股.html'],
  ['HK', '组件/市场/09_港股·香港.html'],
  ['US', '组件/市场/14_美股·指数与功能宫格.html'],
];

const out = [];
for (const [k, rel] of PAGES) {
  await send('Page.navigate', { url: `${BASE}/${encodeURI(rel)}` });
  await new Promise((r) => setTimeout(r, 2000));
  const r = await send('Runtime.evaluate', {
    expression: `JSON.stringify({
      labels: [...document.querySelectorAll('.gi span')].map(e=>e.textContent),
      count: document.querySelectorAll('.gi').length,
      dots: document.querySelectorAll('.dots i').length,
      icards: [...document.querySelectorAll('.icard .n')].map(e=>e.textContent)
    })`,
    returnByValue: true,
  });
  out.push([k, JSON.parse(r.result.result.value)]);
}
fs.writeFileSync('.tmp-grids.json', JSON.stringify(out, null, 2), 'utf8');
console.log('written');
ws.close();
proc.kill();
process.exit(0);
