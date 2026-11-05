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
const r = await launch(9634);
await r.send('Page.navigate', { url: 'http://localhost:8082/' });
await new Promise(res=>setTimeout(res,22000));
const clickText = async (txt) => r.ev(`(() => { const els=[...document.querySelectorAll('*')].filter(x=>x.children.length===0 && (x.innerText||'').trim()==='${txt}'); if(!els.length) return 'nf'; els[els.length-1].click(); return 'ok'; })()`);
console.log('market tab:', JSON.stringify(await clickText('市场')));
await new Promise(res=>setTimeout(res,2500));
// 找到 hot 行的加号按钮
console.log('add:', JSON.stringify(await r.ev(`(() => {
  const btns=[...document.querySelectorAll('div')].filter(d=>{ const t=(d.innerText||'').trim(); return t==='+' && d.getBoundingClientRect().width>10; });
  if(!btns.length) return 'nf';
  btns[0].click(); return 'clicked '+btns.length;
})()`)));
await new Promise(res=>setTimeout(res,1500));
console.log('watch tab:', JSON.stringify(await clickText('自选')));
await new Promise(res=>setTimeout(res,2500));
console.log('trend:', JSON.stringify(await r.ev(`(() => { const s=[...document.querySelectorAll('svg[viewBox="0 0 26 26"]')]; if(!s.length) return 'nosvg'; s[0].dispatchEvent(new MouseEvent('click',{bubbles:true})); return 'clicked '+s.length; })()`)));
await new Promise(res=>setTimeout(res,2500));
console.log(JSON.stringify(await r.ev(`(() => {
  const svgs=[...document.querySelectorAll('svg')].filter(s=>s.getAttribute('viewBox')==='0 0 56 22');
  const rows=[...document.querySelectorAll('div')].filter(d=>d.children.length>=3 && d.querySelector('svg[viewBox="0 0 56 22"]') && /恒生|腾讯|招商|小米|安踏|美团/.test(d.innerText||''));
  const out=rows.slice(0,2).map(row=>{
    const kids=[...row.children].map(c=>{const b=c.getBoundingClientRect(); return {x:Math.round(b.left),w:Math.round(b.width),t:(c.innerText||'').trim().slice(0,14).replace(/\\n/g,'|'),spark:!!c.querySelector('svg[viewBox="0 0 56 22"]')};});
    return {row:(row.innerText||'').slice(0,60).replace(/\\n/g,'|'), kids};
  });
  return { sparkCount: svgs.length, out };
})()`)));
await r.shot('scripts/_shot-watch.png');
r.proc.kill();
process.exit(0);
