// 追踪横屏页旋转容器链（验证宽高是否互换）
import { spawn } from 'node:child_process';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9416;
const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--remote-debugging-port=' + PORT,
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
await send('Page.navigate', { url: 'http://localhost:8082/?route=Landscape' });
await new Promise((r) => setTimeout(r, 5000));

const expr = `
(() => {
  const els = [...document.querySelectorAll('div')];
  const rot = els.find((e) => getComputedStyle(e).transform.startsWith('matrix(0'));
  if (!rot) return 'NO-ROT-FOUND';
  const chain = [];
  let e = rot;
  while (e && e !== document.body) {
    const s = getComputedStyle(e);
    const b = e.getBoundingClientRect();
    chain.push({
      tr: s.transform.slice(0, 46),
      cssW: s.width,
      cssH: s.height,
      boxW: Math.round(b.width),
      boxH: Math.round(b.height),
      x: Math.round(b.left),
      y: Math.round(b.top),
    });
    e = e.parentElement;
  }
  return JSON.stringify(chain);
})()
`;
const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
const val = r.result.result.value;
try {
  console.log(JSON.parse(val).map((o) => JSON.stringify(o)).join('\n'));
} catch {
  console.log(val);
}
ws.close();
proc.kill();
process.exit(0);
