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

// 通用：找出「指数卡」元素 —— 宽约 113、高约 79、含 3 个文本
const DUMP = `(() => {
  const all=[...document.querySelectorAll('div')];
  const hits=all.filter(e=>{
    const r=e.getBoundingClientRect();
    const cs=getComputedStyle(e);
    return r.width>100 && r.width<125 && r.height>60 && r.height<130 && cs.borderRadius!=='0px' && e.children.length>=3;
  });
  return hits.slice(0,2).map(e=>{
    const r=e.getBoundingClientRect(); const cs=getComputedStyle(e);
    return { rect:[+r.x.toFixed(1),+r.y.toFixed(1),+r.width.toFixed(1),+r.height.toFixed(1)], pad:cs.padding, rad:cs.borderRadius, bg:cs.backgroundColor, border:cs.borderWidth+' '+cs.borderColor,
      kids:[...e.children].map(c=>{const kr=c.getBoundingClientRect();const kc=getComputedStyle(c);return [c.tagName, +kr.x.toFixed(1),+kr.y.toFixed(1),+kr.width.toFixed(1),+kr.height.toFixed(1), kc.fontSize, kc.fontWeight, kc.color, (c.textContent||'').trim().slice(0,10)];}) };
  });
})()`;

const out = {};
{
  const p = await launch(9540);
  await p.send('Page.navigate', { url: `file:///${ROOT.replace(/\\/g,'/')}/20261102.html` });
  await new Promise(r=>setTimeout(r,3200));
  await p.ev(`(() => { const app=document.getElementById('app'); app.dataset.theme='white'; document.documentElement.style.setProperty('--z','1'); app.style.width='390px'; app.style.maxWidth='390px'; app.style.height='844px'; app.style.zoom='1'; switchTab('market'); setM('港股'); return 'ok'; })()`);
  await new Promise(r=>setTimeout(r,900));
  out.proto = await p.ev(DUMP);
  p.ws.close(); p.proc.kill();
}
{
  const r = await launch(9541);
  await r.send('Page.navigate', { url: `${RN_URL}/` });
  await new Promise(res=>setTimeout(res,5000));
  await r.ev(`(() => { try{ localStorage.setItem('hst.theme', JSON.stringify({name:'white',riseFall:'redUp',fontSizeLevel:'normal'})); }catch(e){} return 'ok'; })()`);
  await r.send('Page.navigate', { url: `${RN_URL}/?route=Tabs` });
  await new Promise(res=>setTimeout(res,14000));
  await r.ev(`(() => { try{ const el=document.getElementById('root'); if(el){el.style.width='390px';el.style.maxWidth='390px';} }catch(e){} return 'ok'; })()`);
  await r.ev(`(() => { const tabs=[...document.querySelectorAll('[role=tab]')]; const t=tabs.find(x=>x.getAttribute('aria-label')==='港股'); if(t)t.click(); return 'ok'; })()`);
  await new Promise(res=>setTimeout(res,2000));
  out.rn = await r.ev(DUMP);
  r.ws.close(); r.proc.kill();
}
fs.writeFileSync(path.join(ROOT, '.tmp-idxcard.json'), JSON.stringify(out, null, 1), 'utf8');
console.log('written');
process.exit(0);
