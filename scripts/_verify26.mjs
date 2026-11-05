import { spawn } from 'node:child_process';
import fs from 'node:fs';
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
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
const r = await launch(9635);
await r.send('Page.navigate', { url: 'http://localhost:8082/' });
await new Promise(res=>setTimeout(res,22000));
const clickText = async (txt) => r.ev(`(() => { const els=[...document.querySelectorAll('*')].filter(x=>x.children.length===0 && (x.innerText||'').trim()==='${txt}'); if(!els.length) return 'nf'; els[els.length-1].click(); return 'ok'; })()`);
await clickText('市场');
await new Promise(res=>setTimeout(res,2500));
console.log('add:', JSON.stringify(await r.ev(`(() => {
  const btns=[...document.querySelectorAll('div')].filter(d=>{ const t=(d.innerText||'').trim(); return t==='+' && d.getBoundingClientRect().width>10; });
  if(!btns.length) return 'nf';
  btns[0].click(); return 'clicked '+btns.length;
})()`)));
await new Promise(res=>setTimeout(res,1500));
await clickText('自选');
await new Promise(res=>setTimeout(res,2500));
console.log('watch html:', JSON.stringify(await r.ev(`(() => {
  const t=document.body.innerText||'';
  return t.slice(0,600);
})()`)));
console.log('spark svg count before:', JSON.stringify(await r.ev(`[...document.querySelectorAll('svg')].map(s=>s.getAttribute('viewBox')).join(',')`)));
// find trend button by its parent with spark icon in lbar
console.log('click trend:', JSON.stringify(await r.ev(`(() => {
  const s=[...document.querySelectorAll('svg[viewBox="0 0 26 26"]')];
  const info=s.map(x=>{const b=x.getBoundingClientRect();return {y:Math.round(b.top),stroke:x.getAttribute('stroke')};});
  return JSON.stringify(info);
})()`)));
r.proc.kill();
process.exit(0);
