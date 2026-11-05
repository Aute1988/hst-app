import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const RN_URL = 'http://localhost:8082';
async function launch(port) {
  const proc = spawn(CHROME, ['--headless=new','--disable-gpu','--no-sandbox','--hide-scrollbars',`--remote-debugging-port=${port}`,'--window-size=390,844','about:blank'], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 2500));
  const { default: WS } = await import('ws');
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page = targets.find((t) => t.type === 'page');
  const ws = new WS(page.webSocketDebuggerUrl);
  let id = 0; const pending = new Map();
  const send = (m, p = {}) => { const i = ++id; ws.send(JSON.stringify({id:i,method:m,params:p})); return new Promise(r=>pending.set(i,r)); };
  ws.on('message', (raw) => { const m = JSON.parse(raw.toString()); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
  await new Promise((r) => ws.on('open', r));
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width:390, height:844, deviceScaleFactor:2, mobile:true });
  const ev = async (e) => {
    const res = await send('Runtime.evaluate', { expression:e, returnByValue:true, awaitPromise:true });
    if (res.result?.exceptionDetails) return { __err: res.result.exceptionDetails.exception?.description };
    return res.result?.result?.value;
  };
  return { proc, ws, send, ev };
}
const out = {};
const r = await launch(9619);
await r.send('Page.navigate', { url: `${RN_URL}/` });
await new Promise(res=>setTimeout(res,22000));
await r.ev(`(() => { const el=document.getElementById('root'); if(el){el.style.width='390px';el.style.maxWidth='390px';}return 'ok'; })()`);

// 市场 tab -> 点击上证指数 -> 观察 route-Detail 的 transform 变化
out.before = await r.ev(`(() => {
  const d=document.querySelector('[data-testid="route-Detail"]');
  return d?getComputedStyle(d).transform:'no-detail';
})()`);
await r.ev(`(() => {
  const t=[...document.querySelectorAll('[role=tab]')].find(x=>(x.innerText||'').trim()==='市场'); if(t) t.click(); return !!t;
})()`);
await new Promise(res=>setTimeout(res,1500));
await r.ev(`(() => {
  const els=[...document.querySelectorAll('*')].filter(e=>(e.textContent||'').trim()==='上证指数');
  els.sort((a,b)=>a.children.length-b.children.length);
  if(els[0]) els[0].click();
  return els.length;
})()`);
// 采样 transform
const samples=[];
for(let i=0;i<8;i++){
  await new Promise(res=>setTimeout(res,60));
  samples.push(await r.ev(`(() => {
    const d=document.querySelector('[data-testid="route-Detail"]');
    if(!d) return 'none';
    const cs=getComputedStyle(d);
    return { t: cs.transform, dur: cs.transitionDuration };
  })()`));
}
out.enterSamples = samples;
await new Promise(res=>setTimeout(res,1500));
out.settled = await r.ev(`(() => {
  const d=document.querySelector('[data-testid="route-Detail"]');
  if(!d) return 'none';
  const cs=getComputedStyle(d);
  return { t: cs.transform, dur: cs.transitionDuration, prop: cs.transitionProperty };
})()`);
console.log(JSON.stringify(out,null,1));
r.proc.kill();
process.exit(0);
