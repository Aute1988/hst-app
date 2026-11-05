// 打开横屏页并抓控制台错误 + 截图
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9417;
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
const logs = [];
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
    return;
  }
  if (m.method === 'Runtime.consoleAPICalled') {
    logs.push(
      '[' + m.params.type + '] ' +
        m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300),
    );
  }
  if (m.method === 'Runtime.exceptionThrown') {
    const d = m.params.exceptionDetails;
    logs.push('[EXCEPTION] ' + (d.exception?.description || d.text).slice(0, 400));
  }
});
await new Promise((r) => ws.on('open', r));
await send('Page.enable');
await send('Runtime.enable');
await send('Log.enable');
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
await new Promise((r) => setTimeout(r, 6000));

// 检查关键元素
const probe = await send('Runtime.evaluate', {
  expression: `(()=>{
    const svgs=[...document.querySelectorAll('svg')].map(s=>{const b=s.getBoundingClientRect();return {w:Math.round(b.width),h:Math.round(b.height),x:Math.round(b.left),y:Math.round(b.top),vb:s.getAttribute('viewBox'),aw:s.getAttribute('width')}});
    const bodyLen = document.body.innerText.length;
    return JSON.stringify({ svgCount: svgs.length, bigSvgs: svgs.filter(s=>s.w>200), bodyLen });
  })()`,
  returnByValue: true,
});
console.log('PROBE:', probe.result.result.value);
console.log('LOGS:');
console.log(logs.slice(0, 25).join('\n'));

const s = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync('.tmp-ls3.png', Buffer.from(s.result.data, 'base64'));
ws.close();
proc.kill();
process.exit(0);
