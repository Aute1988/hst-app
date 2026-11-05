/** 回归检查：市场页 A股/港股/美股 + 自选页 的块宽与文本 */
import fs from 'node:fs';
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

const BLOCKS = `(() => {
  const all=[...document.querySelectorAll('[data-testid="route-Tabs"] div')];
  const out=[];
  for (const e of all) {
    const cs=getComputedStyle(e);
    if (cs.borderRadius==='16px' && e.children.length>0 && parseFloat(cs.marginLeft)>0) {
      const r=e.getBoundingClientRect();
      if (r.width>300) out.push([+r.x.toFixed(1), +r.width.toFixed(1), +r.height.toFixed(1), cs.marginLeft+'/'+cs.marginRight]);
    }
  }
  return out.slice(0,6);
})()`;

const out = {};
{
  const r = await launch(9550);
  await r.send('Page.navigate', { url: `${RN_URL}/` });
  await new Promise(res=>setTimeout(res,5000));
  await r.send('Page.navigate', { url: `${RN_URL}/?route=Tabs` });
  await new Promise(res=>setTimeout(res,14000));
  await r.ev(`(() => { try{ const el=document.getElementById('root'); if(el){el.style.width='390px';el.style.maxWidth='390px';} }catch(e){} return 'ok'; })()`);
  for (const tab of ['A股','港股','美股']) {
    await r.ev(`(() => { const tabs=[...document.querySelectorAll('[role=tab]')]; const t=tabs.find(x=>x.getAttribute('aria-label')===${JSON.stringify(tab)}); if(t)t.click(); return 'ok'; })()`);
    await new Promise(res=>setTimeout(res,1500));
    out['mkt-'+tab] = await r.ev(BLOCKS);
    out['txt-'+tab] = await r.ev(`document.body.innerText.replace(/\\n+/g,' | ').slice(0,240)`);
  }
  r.ws.close(); r.proc.kill();
}
{
  const r = await launch(9551);
  await r.send('Page.navigate', { url: `${RN_URL}/` });
  await new Promise(res=>setTimeout(res,5000));
  await r.send('Page.navigate', { url: `${RN_URL}/?route=Tabs` });
  await new Promise(res=>setTimeout(res,14000));
  await r.ev(`(() => { try{ const el=document.getElementById('root'); if(el){el.style.width='390px';el.style.maxWidth='390px';} }catch(e){} return 'ok'; })()`);
  await r.ev(`(() => { const tabs=[...document.querySelectorAll('[role=tab]')]; const t=tabs.find(x=>(x.textContent||'').trim()==='自选'); if(t)t.click(); return 'ok'; })()`);
  await new Promise(res=>setTimeout(res,1800));
  out.watch = await r.ev(BLOCKS);
  r.ws.close(); r.proc.kill();
}
fs.writeFileSync(path.join(ROOT, '.tmp-regress.json'), JSON.stringify(out, null, 1), 'utf8');
console.log('written');
process.exit(0);
