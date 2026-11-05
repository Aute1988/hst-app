import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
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
  const shot = async (file) => { const r2 = await send('Page.captureScreenshot', { format:'png' }); fs.writeFileSync(file, Buffer.from(r2.result.data, 'base64')); };
  return { proc, ws, send, ev, shot };
}
const r = await launch(9630);
await r.send('Page.navigate', { url: `${RN_URL}/` });
await new Promise(res=>setTimeout(res,22000));
await r.ev(`(() => { const el=document.getElementById('root'); if(el){el.style.width='390px';el.style.maxWidth='390px';}return 'ok'; })()`);
// 市场页添加自选：点「腾讯控股」行的加号按钮
await r.ev(`(() => { const t=[...document.querySelectorAll('[role=tab]')].find(x=>(x.innerText||'').trim()==='市场'); if(t) t.click(); return !!t; })()`);
await new Promise(res=>setTimeout(res,1500));
await r.ev(`(() => { const t=[...document.querySelectorAll('[role=tab]')].find(x=>(x.innerText||'').trim()==='港股'); if(t) t.click(); return !!t; })()`);
await new Promise(res=>setTimeout(res,1600));
const added = await r.ev(`(() => {
  const root=document.querySelector('[data-testid="route-Tabs"]');
  const row=[...root.querySelectorAll('*')].find(e=>(e.textContent||'').includes('腾讯控股') && e.children.length>=2 && e.children.length<=4);
  if(!row) return 'no-row';
  const btn=[...row.querySelectorAll('*')].find(e=>(e.textContent||'').trim()==='+' || (e.innerHTML||'').includes('M12 5v14M5 12h14'));
  if(!btn) return 'no-btn';
  btn.click(); return 'added';
})()`);
await new Promise(res=>setTimeout(res,1500));
// 自选页 + 走势
await r.ev(`(() => { const t=[...document.querySelectorAll('[role=tab]')].find(x=>(x.innerText||'').trim()==='自选'); if(t) t.click(); return !!t; })()`);
await new Promise(res=>setTimeout(res,1600));
await r.ev(`(() => {
  const root=document.querySelector('[data-testid="route-Tabs"]');
  const svg=[...root.querySelectorAll('svg')].find(s=>(s.innerHTML||'').includes('M3 18 9 11l5 4 9-9'));
  if(!svg) return 'no-trend';
  let node=svg;
  for(let i=0;i<6&&node;i++){ if(node.click) { node.click(); break; } node=node.parentElement; }
  return 'clicked';
})()`);
await new Promise(res=>setTimeout(res,1800));
const res = await r.ev(`(() => {
  const root=document.querySelector('[data-testid="route-Tabs"]');
  const svgs=[...root.querySelectorAll('svg')].filter(s=>s.getAttribute('viewBox')==='0 0 56 22');
  if(!svgs.length) return { spark:false, watchText:(root.innerText||'').slice(0,200) };
  const poly=svgs[0];
  let row=poly;
  for(let i=0;i<7&&row;i++){
    const kids=[...row.children];
    if(kids.length>=3 && kids.some(c=>c.querySelector('svg[viewBox="0 0 56 22"]'))) break;
    row=row.parentElement;
  }
  const kids=[...row.children].map(c=>{
    const r=c.getBoundingClientRect();
    return { x:Math.round(r.left), w:Math.round(r.width), txt:(c.innerText||'').trim().slice(0,10).replace(/\\n/g,'|'), spark: !!c.querySelector('svg[viewBox="0 0 56 22"]') };
  });
  return { spark:true, count:svgs.length, kids };
})()`);
console.log(JSON.stringify(res,null,1));
await r.shot(path.join(process.cwd(),'scripts','_shot-watch.png'));
r.proc.kill();
process.exit(0);
