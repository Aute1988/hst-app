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
  const click = async (x, y) => {
    await send('Input.dispatchMouseEvent', { type:'mousePressed', x, y, button:'left', clickCount:1 });
    await send('Input.dispatchMouseEvent', { type:'mouseReleased', x, y, button:'left', clickCount:1 });
  };
  return { proc, ws, send, ev, shot, click };
}
const r = await launch(9636);
await r.send('Page.navigate', { url: 'http://localhost:8082/' });
await new Promise(res=>setTimeout(res,22000));
const clickText = async (txt) => r.ev(`(() => { const els=[...document.querySelectorAll('*')].filter(x=>x.children.length===0 && (x.innerText||'').trim()==='${txt}'); if(!els.length) return 'nf'; els[els.length-1].click(); return 'ok'; })()`);
await clickText('市场');
await new Promise(res=>setTimeout(res,2500));
// add first two watch stocks
for (let i=0;i<2;i++){
  await r.ev(`(() => {
    const btns=[...document.querySelectorAll('div')].filter(d=>(d.innerText||'').trim()==='+' && d.getBoundingClientRect().width>10);
    const b=btns[${i}]; if(!b) return 'nf'; const r=b.getBoundingClientRect(); window.__c={x:r.left+r.width/2,y:r.top+r.height/2}; b.scrollIntoView({block:'center'}); const r2=b.getBoundingClientRect(); window.__c={x:r2.left+r2.width/2,y:r2.top+r2.height/2}; return JSON.stringify(window.__c);
  })()`);
  const c = await r.ev(`window.__c`);
  if (c && c.x) { await r.click(c.x, c.y); }
  await new Promise(res=>setTimeout(res,1200));
}
await clickText('自选');
await new Promise(res=>setTimeout(res,2500));
// find trend icon position
const pos = await r.ev(`(() => { const s=[...document.querySelectorAll('svg[viewBox="0 0 26 26"]')]; const b=s[0].getBoundingClientRect(); return {x:b.left+b.width/2,y:b.top+b.height/2}; })()`);
console.log('trend pos', JSON.stringify(pos));
await r.click(pos.x, pos.y);
await new Promise(res=>setTimeout(res,2500));
console.log('svgs:', JSON.stringify(await r.ev(`[...document.querySelectorAll('svg')].map(s=>s.getAttribute('viewBox')).filter(v=>v&&v.includes('56'))`)));
console.log(JSON.stringify(await r.ev(`(() => {
  const svgs=[...document.querySelectorAll('svg[viewBox="0 0 56 22"]')];
  if(!svgs.length) return { spark:0 };
  const s0=svgs[0];
  let row=s0; for(let i=0;i<8&&row;i++){ if(row.children.length>=3) break; row=row.parentElement; }
  const kids=[...row.children].map(c=>{const b=c.getBoundingClientRect(); return {x:Math.round(b.left),w:Math.round(b.width),t:(c.innerText||'').trim().slice(0,14).replace(/\\n/g,'|'),spark:!!c.querySelector('svg[viewBox="0 0 56 22"]')};});
  return { spark: svgs.length, rowText:(row.innerText||'').slice(0,60).replace(/\\n/g,'|'), kids };
})()`)));
await r.shot('scripts/_shot-watch.png');
r.proc.kill();
process.exit(0);
