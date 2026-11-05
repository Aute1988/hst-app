import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const URL_ = process.argv[2];
const JS_FILE = process.argv[3];
const OUT = process.argv[4];
const PRE = process.argv[5]; // optional JS run before main eval (after nav)

const proc = spawn(CHROME, ['--headless=new','--disable-gpu','--no-sandbox','--hide-scrollbars','--remote-debugging-port=9411','--window-size=390,844','about:blank'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 2500));
const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9411/json/list')).json();
const page = targets.find((t) => t.type === 'page');
const ws = new WS(page.webSocketDebuggerUrl);
let id = 0; const pending = new Map();
const send = (method, params = {}) => { const i = ++id; ws.send(JSON.stringify({id:i,method,params})); return new Promise(r=>pending.set(i,r)); };
ws.on('message', (raw) => { const m = JSON.parse(raw.toString()); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
await new Promise((r) => ws.on('open', r));
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width:390, height:844, deviceScaleFactor:2, mobile:true });
if (process.env.LS) {
  await send('Page.addScriptToEvaluateOnNewDocument', { source: process.env.LS });
}
await send('Page.navigate', { url: URL_ });
await new Promise(r=>setTimeout(r, 6000));
const ev = async (e) => {
  const res = await send('Runtime.evaluate', { expression:e, returnByValue:true, awaitPromise:true });
  if (res.result?.exceptionDetails) return 'EXC:' + JSON.stringify(res.result.exceptionDetails.exception?.description || res.result.exceptionDetails.text);
  return res.result?.result?.value;
};
if (PRE) {
  console.log('PRE:', await ev(fs.readFileSync(PRE,'utf8')));
  await new Promise(r=>setTimeout(r, 1200));
}
const expr = fs.readFileSync(JS_FILE,'utf8');
const v = await ev(expr);
console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 1));
if (OUT) {
  const shot = await send('Page.captureScreenshot', { format:'png' });
  fs.writeFileSync(OUT, Buffer.from(shot.result.data,'base64'));
  console.log('saved', OUT);
}
ws.close(); proc.kill(); process.exit(0);
