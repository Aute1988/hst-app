import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const RN_URL = 'http://localhost:8082';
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
  return { proc, ws, send, ev };
}
const out = {};
const r = await launch(9622);
await r.send('Page.navigate', { url: `${RN_URL}/` });
await new Promise(res=>setTimeout(res,22000));
await r.ev(`(() => { const el=document.getElementById('root'); if(el){el.style.width='390px';el.style.maxWidth='390px';}return 'ok'; })()`);

const readGrids = () => r.ev(`(() => {
  const root=document.querySelector('[data-testid="route-Tabs"]');
  const all=[...root.querySelectorAll('*')];
  let grid=null;
  for(const e of all){ const kids=[...e.children].filter(k=>k.querySelector('svg')); if(kids.length>=4 && kids.length===e.children.length){ grid=e; break; } }
  if(!grid) return 'NO-GRID';
  return [...grid.children].map(c=>{
    const svg=c.querySelector('svg');
    const shapes=svg?[...svg.querySelectorAll('rect,path,circle')].map(n=>n.getAttribute('fill')).filter(Boolean):[];
    const label=[...c.querySelectorAll('*')].map(n=>(n.textContent||'').trim()).filter(Boolean).pop();
    return { label, fills:[...new Set(shapes)] };
  });
})()`);

// 我的页
await r.ev(`(() => { const t=[...document.querySelectorAll('[role=tab]')].find(x=>(x.innerText||'').trim()==='我的'); if(t) t.click(); return !!t; })()`);
await new Promise(res=>setTimeout(res,1600));
out.me = await readGrids();

// 市场页
await r.ev(`(() => { const t=[...document.querySelectorAll('[role=tab]')].find(x=>(x.innerText||'').trim()==='市场'); if(t) t.click(); return !!t; })()`);
await new Promise(res=>setTimeout(res,1600));
out.market = await readGrids();

// 主题切换 4 次，读取每个主题下我的页配色
const themes=[];
for(let k=0;k<5;k++){
  await r.ev(`(() => {
    const b=[...document.querySelectorAll('*')].filter(e=>(e.getAttribute('title')||'')==='切换主题');
    if(b[0]) b[0].click(); return b.length;
  })()`);
  await new Promise(res=>setTimeout(res,900));
  await r.ev(`(() => { const t=[...document.querySelectorAll('[role=tab]')].find(x=>(x.innerText||'').trim()==='我的'); if(t) t.click(); })()`);
  await new Promise(res=>setTimeout(res,1000));
  const g = await readGrids();
  themes.push({ g: Array.isArray(g)? g.map(x=>({l:x.label,f:x.fills})) : g });
}
out.themes = themes;
console.log(JSON.stringify(out,null,1));
r.proc.kill();
process.exit(0);
