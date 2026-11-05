/** 核验：指数详情页是否有「成分股」区块（原型 vs RN） */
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
const DUMP = `(() => {
  const root=document.body;
  const txt=(root.innerText||'');
  const has=(s)=>txt.includes(s);
  const cons=document.querySelector('#consBox');
  const ob=document.querySelector('.ob');
  return {
    has成分股: has('成分股'),
    has五档: has('买1')&&has('卖1'),
    consBox: !!cons,
    consTitle: cons ? (cons.querySelector('.sec-h b')||{}).textContent : null,
    consRows: cons ? cons.querySelectorAll('.tbl .tr').length : 0,
    obRows: ob ? ob.querySelectorAll('div').length : 0,
    obGap: ob ? getComputedStyle(ob).gap : null,
  };
})()`;
const out = {};
{
  const p = await launch(9570);
  await p.send('Page.navigate', { url: `file:///${ROOT.replace(/\\/g,'/')}/20261102.html` });
  await new Promise(r=>setTimeout(r,3200));
  await p.ev(`(() => { const app=document.getElementById('app'); document.documentElement.style.setProperty('--z','1'); app.style.width='390px'; app.style.maxWidth='390px'; app.style.height='844px'; switchTab('market'); return 'ok'; })()`);
  await p.ev(`(() => { openDetail('SH'); return 'ok'; })()`);
  await new Promise(r=>setTimeout(r,900));
  out['proto-SH'] = await p.ev(DUMP);
  await p.ev(`(() => { pop(); openDetail('00700'); return 'ok'; })()`);
  await new Promise(r=>setTimeout(r,900));
  out['proto-00700'] = await p.ev(DUMP);
  p.ws.close(); p.proc.kill();
}
{
  const r = await launch(9571);
  await r.send('Page.navigate', { url: `${RN_URL}/` });
  await new Promise(res=>setTimeout(res,5000));
  await r.send('Page.navigate', { url: `${RN_URL}/?route=Tabs` });
  await new Promise(res=>setTimeout(res,14000));
  await r.ev(`(() => { try{ const el=document.getElementById('root'); if(el){el.style.width='390px';el.style.maxWidth='390px';} }catch(e){} return 'ok'; })()`);
  out['rn-SH'] = await r.ev(`(() => { const t=[...document.querySelectorAll('*')].find(e=>(e.textContent||'').trim()==='上证指数'); if(t)t.click(); return 'ok'; })()`);
  await new Promise(res=>setTimeout(res,2500));
  out['rn-SH'] = await r.ev(DUMP);
  r.ws.close(); r.proc.kill();
}
console.log(JSON.stringify(out, null, 1));
process.exit(0);
