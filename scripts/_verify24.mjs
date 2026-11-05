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
const r = await launch(9633);
await r.send('Page.navigate', { url: 'http://localhost:8082/' });
await new Promise(res=>setTimeout(res,22000));
// 切到自选 tab
console.log('tab:', JSON.stringify(await r.ev(`(() => { const t=[...document.querySelectorAll('div[role=button],button')].find(x=>(x.innerText||'').trim()==='自选'); if(t){t.click();return 'clicked';} const all=[...document.querySelectorAll('*')].filter(x=>x.children.length===0&&(x.innerText||'').trim()==='自选'); if(all[0]){all[0].click();return 'clicked2';} return 'notfound'; })()`)));
await new Promise(res=>setTimeout(res,2500));
console.log('trend:', JSON.stringify(await r.ev(`(() => { const s=[...document.querySelectorAll('svg[viewBox="0 0 26 26"]')]; if(!s.length) return 'nosvg'; s[0].dispatchEvent(new MouseEvent('click',{bubbles:true})); return 'clicked '+s.length; })()`)));
await new Promise(res=>setTimeout(res,2500));
console.log(JSON.stringify(await r.ev(`(() => {
  const rows=[...document.querySelectorAll('div')].filter(d=>d.innerText && /腾讯控股/.test(d.innerText) && d.children.length<8);
  const out=[];
  for(const row of rows.slice(0,3)){
    const kids=[...row.children].map(c=>{const b=c.getBoundingClientRect(); return {x:Math.round(b.left),w:Math.round(b.width),t:(c.innerText||'').trim().slice(0,12).replace(/\\n/g,'|'),svg:c.querySelectorAll('svg').length};});
    out.push({row:(row.innerText||'').slice(0,60).replace(/\\n/g,'|'), kids});
  }
  return out;
})()`)));
await r.shot('scripts/_shot-watch.png');
r.proc.kill();
process.exit(0);
