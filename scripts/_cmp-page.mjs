// 通用对比脚本：原型 vs RN 某页面，输出整页截图 + 关键 DOM 摘要
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import sharp from 'sharp';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9414;

const protoUrl = process.env.P_URL || 'http://localhost:9455/20261102.html';
const rnUrl = process.env.R_URL || 'http://localhost:8082/';
const protoJs = process.env.P_JS || '';
const rnJs = process.env.R_JS || '';
const outP = process.env.OUT_P || '.tmp-p.png';
const outR = process.env.OUT_R || '.tmp-r.png';
const theme = process.env.THEME || 'dark';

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
  source: `try{localStorage.setItem('hst.theme',JSON.stringify({name:'${theme}',riseFall:'redUp',fontSizeLevel:'normal'}))}catch(e){}`,
});

async function grab(url, js, out) {
  await send('Page.navigate', { url });
  await new Promise((r) => setTimeout(r, 4500));
  // 原型侧也切到目标主题，保证与 RN 侧可比
  await send('Runtime.evaluate', {
    expression: `document.getElementById('app').dataset.theme='${theme}';`,
  });
  await new Promise((r) => setTimeout(r, 600));
  if (js) {
    await send('Runtime.evaluate', { expression: js });
    await new Promise((r) => setTimeout(r, 2500));
  }
  const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  fs.writeFileSync(out, Buffer.from(s.result.data, 'base64'));
  console.log('saved', out);
}

await grab(protoUrl, protoJs, outP);
await grab(rnUrl, rnJs, outR);

ws.close();
proc.kill();
process.exit(0);
