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
const r = await launch(9623);
await r.send('Page.navigate', { url: `${RN_URL}/` });
await new Promise(res=>setTimeout(res,22000));
await r.ev(`(() => { const el=document.getElementById('root'); if(el){el.style.width='390px';el.style.maxWidth='390px';}return 'ok'; })()`);

// 直接按「我的资金 / 账户中心」文本定位宫格项，读其图标 fill 与文字色
const readMeGrid = () => r.ev(`(() => {
  const root=document.querySelector('[data-testid="route-Tabs"]');
  const names=['我的资金','账户中心','资金存入','资金提取','资金转换','活动中心','我的订单','在线客服'];
  const res=[];
  for(const n of names){
    const els=[...root.querySelectorAll('*')].filter(e=>(e.textContent||'').trim()===n && e.children.length===0);
    if(!els[0]) { res.push({n, missing:true}); continue; }
    let item=els[0];
    for(let i=0;i<4&&item;i++){ if(item.querySelector('svg')) break; item=item.parentElement; }
    const svg=item.querySelector('svg');
    const shapes=svg?[...svg.querySelectorAll('rect,path,circle')].map(x=>x.getAttribute('fill')).filter(Boolean):[];
    const cs=getComputedStyle(els[0]);
    res.push({ n, fills:[...new Set(shapes)], labelColor: cs.color, fontSize: cs.fontSize });
  }
  return res;
})()`);

await r.ev(`(() => { const t=[...document.querySelectorAll('[role=tab]')].find(x=>(x.innerText||'').trim()==='我的'); if(t) t.click(); return !!t; })()`);
await new Promise(res=>setTimeout(res,1600));

const themes=[];
for(let k=0;k<5;k++){
  const g = await readMeGrid();
  const theme = await r.ev(`(() => {
    const b=[...document.querySelectorAll('[aria-label]')].filter(e=>(e.getAttribute('aria-label')||'')==='切换主题');
    return b.length? 'clicked':'no-btn';
  })()`);
  themes.push(g);
  await r.ev(`(() => {
    const b=[...document.querySelectorAll('[aria-label]')].filter(e=>(e.getAttribute('aria-label')||'')==='切换主题');
    if(b[0]) b[0].click();
  })()`);
  await new Promise(res=>setTimeout(res,900));
  await r.ev(`(() => { const t=[...document.querySelectorAll('[role=tab]')].find(x=>(x.innerText||'').trim()==='我的'); if(t) t.click(); })()`);
  await new Promise(res=>setTimeout(res,900));
}
out.themes = themes;
console.log(JSON.stringify(out,null,1));
r.proc.kill();
process.exit(0);

