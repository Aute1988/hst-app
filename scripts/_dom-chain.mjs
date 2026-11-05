// 分析 RN 头部 DOM：找 boxShadow / overflow 裁剪链
import { spawn } from 'node:child_process';
import sharp from 'sharp';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9413;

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
await send('Page.navigate', { url: 'http://localhost:8082/?route=News' });
await new Promise((r) => setTimeout(r, 5000));

const r = await send('Runtime.evaluate', {
  expression: `(()=>{
    const out=[];
    const walk=(e,d)=>{
      if(d>9) return;
      const s=getComputedStyle(e); const b=e.getBoundingClientRect();
      if(b.width>300 && b.height>20 && b.top<400){
        out.push({d, tag:e.tagName, top:Math.round(b.top), h:Math.round(b.height),
          pos:s.position, zi:s.zIndex, ov:s.overflow, shadow:s.boxShadow.slice(0,130),
          bg:s.backgroundColor});
      }
      [...e.children].forEach(c=>walk(c,d+1));
    };
    walk(document.body,0);
    return JSON.stringify(out.slice(0,26));
  })()`,
  returnByValue: true,
});
console.log(JSON.parse(r.result.result.value).map((o) => JSON.stringify(o)).join('\n'));

ws.close();
proc.kill();
process.exit(0);
