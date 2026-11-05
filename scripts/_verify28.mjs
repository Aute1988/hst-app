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
    await new Promise(res=>setTimeout(res,60));
    await send('Input.dispatchMouseEvent', { type:'mouseReleased', x, y, button:'left', clickCount:1 });
  };
  return { proc, ws, send, ev, shot, click };
}
const r = await launch(9637);
await r.send('Page.navigate', { url: 'http://localhost:8082/' });
await new Promise(res=>setTimeout(res,22000));
const clickText = async (txt, idx=-1) => r.ev(`(() => { const els=[...document.querySelectorAll('*')].filter(x=>x.children.length===0 && (x.innerText||'').trim()==='${txt}'); if(!els.length) return 'nf'; const e=els[${idx}]; e.scrollIntoView({block:'center'}); const b=e.getBoundingClientRect(); window.__p={x:b.left+b.width/2,y:b.top+b.height/2}; return JSON.stringify(window.__p); })()`);
const doClickText = async (txt, idx=-1) => { const p = await clickText(txt, idx); if (p && p.x) { await r.click(p.x, p.y); return 'clicked'; } return String(p); };
console.log('市场:', await doClickText('市场'));
await new Promise(res=>setTimeout(res,3000));
// 找 hot 列表里的加号按钮：位于 .hot 行
for (let i=0;i<3;i++){
  const p = await r.ev(`(() => {
    const btns=[...document.querySelectorAll('div')].filter(d=>(d.innerText||'').trim()==='+' && d.getBoundingClientRect().width>=15 && d.getBoundingClientRect().height>=15);
    if(!btns.length) return null;
    const b=btns[${i}]; if(!b) return null;
    b.scrollIntoView({block:'center'});
    const r2=b.getBoundingClientRect();
    return {x:r2.left+r2.width/2,y:r2.top+r2.height/2};
  })()`);
  if (!p) { console.log('no add btn', i); break; }
  await r.click(p.x, p.y);
  await new Promise(res=>setTimeout(res,900));
}
console.log('自选:', await doClickText('自选'));
await new Promise(res=>setTimeout(res,3000));
const bodyText = await r.ev(`document.body.innerText`);
console.log('has stock rows?', /贵州茅台|平安银行|招商银行|比亚迪|腾讯/.test(bodyText||''));
console.log(String(bodyText).slice(-800));
r.proc.kill();
process.exit(0);
