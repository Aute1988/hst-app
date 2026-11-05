/**
 * 临时核验：资讯页标签文字颜色（精确取渲染节点）
 */
import { spawn } from 'node:child_process';

const PORT = 9394;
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
await send('Page.addScriptToEvaluateOnNewDocument', {
  source:
    "try{localStorage.setItem('hst.theme',JSON.stringify({name:'dark',riseFall:'redUp',fontSizeLevel:'normal'}))}catch(e){}",
});
await send('Page.navigate', { url: 'http://localhost:8082/?route=News' });
await new Promise((r) => setTimeout(r, 11000));

const res = await send('Runtime.evaluate', {
  expression: `(() => {
  const out = [];
  const all = [...document.querySelectorAll('div,span')];
  for (const t of ['特朗普媒体科技集团','南方沙特','穆迪','标普500指数']) {
    const els = all.filter((e) => e.children.length === 0 && (e.textContent||'').trim() === t);
    els.forEach((e) => {
      const cs = getComputedStyle(e);
      const p = e.parentElement;
      const pcs = getComputedStyle(p);
      out.push(t + ' | color=' + cs.color + ' | bg=' + pcs.backgroundColor + ' | tag=' + e.tagName + ' | parentTag=' + p.tagName + ' | opacity=' + cs.opacity);
    });
    if (!els.length) out.push(t + ' | NOT FOUND');
  }
  return out.join('\\n');
})()`,
  returnByValue: true,
});
console.log(res.result?.result?.value);
proc.kill();
process.exit(0);
