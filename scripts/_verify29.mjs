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
    await new Promise(res=>setTimeout(res,80));
    await send('Input.dispatchMouseEvent', { type:'mouseReleased', x, y, button:'left', clickCount:1 });
  };
  return { proc, ws, send, ev, shot, click };
}
const r = await launch(9638);
await r.send('Page.navigate', { url: 'http://localhost:8082/' });
await new Promise(res=>setTimeout(res,22000));
const findText = (txt, idx=-1) => r.ev(`(() => {
  const els=[...document.querySelectorAll('*')].filter(x=>x.children.length===0 && (x.innerText||'').trim()==='${txt}');
  if(!els.length) return null;
  const e=els[${idx}];
  const b=e.getBoundingClientRect();
  return {x:b.left+b.width/2,y:b.top+b.height/2,w:b.width,h:b.height};
})()`);
const clickText = async (txt, idx=-1) => { const p = await findText(txt, idx); if (!p) return 'nf'; await r.click(p.x, p.y); return 'ok'; };
console.log('市场:', await clickText('市场'));
await new Promise(res=>setTimeout(res,3000));
console.log('自选:', await clickText('自选'));
await new Promise(res=>setTimeout(res,3000));
const t = await r.ev(`document.body.innerText`);
console.log('on watch?', /添加自选，实时查看行情/.test(t||''), 'rows:', /贵州茅台/.test(t||''));
// find trend svg
const p = await r.ev(`(() => { const s=[...document.querySelectorAll('svg[viewBox="0 0 26 26"]')]; if(!s.length) return null; const b=s[0].getBoundingClientRect(); return {x:b.left+b.width/2,y:b.top+b.height/2}; })()`);
console.log('trend', JSON.stringify(p));
if (p) { await r.click(p.x, p.y); }
await new Promise(res=>setTimeout(res,3000));
console.log('spark svgs:', JSON.stringify(await r.ev(`[...document.querySelectorAll('svg')].filter(s=>s.getAttribute('viewBox')==='0 0 56 22').length`)));
console.log(JSON.stringify(await r.ev(`(() => {
  const svgs=[...document.querySelectorAll('svg[viewBox="0 0 56 22"]')];
  if(!svgs.length) return {spark:0};
  const s0=svgs[0];
  let row=s0; for(let i=0;i<8;i++){ if(row.children.length>=3) break; row=row.parentElement; }
  const kids=[...row.children].map(c=>{const b=c.getBoundingClientRect(); return {x:Math.round(b.left),w:Math.round(b.width),t:(c.innerText||'').trim().slice(0,16).replace(/\\n/g,'|'),spark:!!c.querySelector('svg[viewBox="0 0 56 22"]')};});
  return {spark:svgs.length, rowText:(row.innerText||'').slice(0,60).replace(/\\n/g,'|'), kids};
})()`)));
await r.shot('scripts/_shot-watch.png');
r.proc.kill();
process.exit(0);
