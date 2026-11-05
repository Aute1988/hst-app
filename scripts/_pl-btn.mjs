/** 对比：战略配售 已认购按钮（原型 ↔ RN） */
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const RN_URL = 'http://localhost:8081';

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
    const res = await send('Runtime.evaluate', { expression:e, returnByValue:true });
    if (res.result?.exceptionDetails) return { __err: res.result.exceptionDetails.exception?.description };
    return res.result?.result?.value;
  };
  return { proc, ws, send, ev };
}

const PROTO = `(() => {
  const app=document.getElementById('app');
  app.dataset.theme='white';
  const fn=window.openFeat?null:null;
  // 直接调用 F.战略配售
  try{ F.战略配售(); }catch(e){ return {__err:''+e}; }
  const b=[...document.querySelectorAll('.fbtn')][0];
  if(!b) return {__err:'no fbtn'};
  const cs=getComputedStyle(b); const r=b.getBoundingClientRect();
  return { text:b.textContent.trim(), w:+r.width.toFixed(1), h:+r.height.toFixed(1), bg:cs.backgroundColor, bgImg:cs.backgroundImage.slice(0,60), color:cs.color, border:cs.borderWidth+' '+cs.borderColor, radius:cs.borderRadius, shadow:cs.boxShadow.slice(0,60), fs:cs.fontSize, fw:cs.fontWeight, mtop:cs.marginTop, display:cs.display };
})()`;

const RN = `(() => {
  const all=[...document.querySelectorAll('[data-testid="route-StrategicPlacement"] *')];
  const btn=all.find(e=>(e.textContent||'').trim()==='认购');
  if(!btn) return {__err:'not found', sample: all.slice(0,5).map(e=>e.tagName)};
  let b=btn;
  const cs=getComputedStyle(b); const r=b.getBoundingClientRect();
  const wrap=b.closest('div');
  const wcs=wrap?getComputedStyle(wrap):null; const wr=wrap?wrap.getBoundingClientRect():null;
  return { text:b.textContent.trim(), w:+r.width.toFixed(1), h:+r.height.toFixed(1), bg:cs.backgroundColor, bgImg:cs.backgroundImage.slice(0,60), color:cs.color, border:cs.borderWidth+' '+cs.borderColor, radius:cs.borderRadius, shadow:cs.boxShadow.slice(0,60), fs:cs.fontSize, fw:cs.fontWeight, mtop:cs.marginTop, wrapW: wr?+wr.width.toFixed(1):null, wrapH: wr?+wr.height.toFixed(1):null };
})()`;

const out = {};
{
  const p = await launch(9480);
  await p.send('Page.navigate', { url: `file:///${ROOT.replace(/\\/g,'/')}/20261102.html` });
  await new Promise(r=>setTimeout(r,3000));
  await p.ev(`(() => { const app=document.getElementById('app'); app.style.width='390px'; app.style.maxWidth='390px'; app.style.height='844px'; app.style.zoom='1'; return 'ok'; })()`);
  out.proto = await p.ev(PROTO);
  console.log('proto', JSON.stringify(out.proto));
  p.ws.close(); p.proc.kill();
}
{
  const r = await launch(9481);
  await r.send('Page.navigate', { url: `${RN_URL}/` });
  await new Promise(res=>setTimeout(res,5000));
  await r.send('Page.navigate', { url: `${RN_URL}/?route=StrategicPlacement` });
  await new Promise(res=>setTimeout(res,13000));
  await r.ev(`(() => { try{ const el=document.getElementById('root'); if(el){el.style.width='390px';el.style.maxWidth='390px';} }catch(e){} return 'ok'; })()`);
  out.rn = await r.ev(RN);
  console.log('rn', JSON.stringify(out.rn));
  r.ws.close(); r.proc.kill();
}
process.exit(0);
