// 对比原型与 RN 的个股详情页「资金流向」饼图区块
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9418;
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

async function shot(url, js, out) {
  await send('Page.navigate', { url });
  await new Promise((r) => setTimeout(r, 4500));
  await send('Runtime.evaluate', {
    expression: `document.getElementById('app').dataset.theme='dark';`,
  });
  await new Promise((r) => setTimeout(r, 600));
  if (js) {
    await send('Runtime.evaluate', { expression: js });
    await new Promise((r) => setTimeout(r, 2500));
  }
  // 滚动到饼图
  await send('Runtime.evaluate', {
    expression: `(function(){
      const t=[...document.querySelectorAll('*')].find(e=>e.textContent&&e.textContent.trim()==='资金流向');
      if(t){ t.scrollIntoView({block:'start'}); window.scrollBy(0,-40); }
      const sc=document.querySelector('.scroll')||document.scrollingElement;
      if(sc&&!t) sc.scrollTop=600;
      return 'ok';
    })()`,
  });
  await new Promise((r) => setTimeout(r, 1200));
  const s = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(out, Buffer.from(s.result.data, 'base64'));
  console.log('saved', out);
}

await shot(
  'http://localhost:9455/20261102.html',
  "openDetail('00700')",
  '.tmp-pie-p.png',
);
await shot(
  'http://localhost:8082/?route=Detail&code=00700',
  '',
  '.tmp-pie-r.png',
);

ws.close();
proc.kill();
process.exit(0);
