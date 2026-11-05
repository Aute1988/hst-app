/**
 * 临时核验脚本：检查暗色主题下资讯页标签文字配色 / 频道管理图标配色。
 */
import { spawn } from 'node:child_process';

const ROUTE = process.argv[2] ?? 'News';
const PORT = 9391;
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
await send('Page.navigate', { url: `http://localhost:8082/?route=${ROUTE}` });
await new Promise((r) => setTimeout(r, 9000));

const res = await send('Runtime.evaluate', {
  expression: `(() => {
  const out = [];
  document.querySelectorAll('div').forEach((d) => {
    const t = (d.textContent || '').trim();
    if (['特朗普媒体科技集团','南方沙特','穆迪','标普500指数'].includes(t)) {
      const cs = getComputedStyle(d);
      out.push(t + ' | color=' + cs.color + ' | bg=' + getComputedStyle(d.parentElement).backgroundColor);
    }
  });
  // 频道管理图标（more svg）
  const svgs = [...document.querySelectorAll('svg')].filter((s) => s.getAttribute('viewBox') === '0 0 28 24');
  svgs.forEach((s) => {
    const p = s.querySelector('path');
    if (p) out.push('MORE svg path fill=' + (p.getAttribute('fill') || getComputedStyle(p).fill));
  });
  return out.join('\\n');
})()`,
  returnByValue: true,
});
console.log(res.result?.result?.value ?? JSON.stringify(res.result));
proc.kill();
process.exit(0);
