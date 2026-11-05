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
const r = await launch(9626);
await r.send('Page.navigate', { url: `${RN_URL}/` });
await new Promise(res=>setTimeout(res,22000));
await r.ev(`(() => { const el=document.getElementById('root'); if(el){el.style.width='390px';el.style.maxWidth='390px';}return 'ok'; })()`);

const goTab = async (name) => {
  await r.ev(`(() => { const t=[...document.querySelectorAll('[role=tab]')].find(x=>(x.innerText||'').trim()==='${name}'); if(t) t.click(); return !!t; })()`);
  await new Promise(res=>setTimeout(res,1300));
};
// 只输出 ASCII：宫格图标 fill 集合 + 文字色 + 页面背景
const snapshot = () => r.ev(`(() => {
  const root=document.querySelector('[data-testid="route-Tabs"]');
  const labels=[...root.querySelectorAll('*')].filter(e=>e.children.length===0 && (e.textContent||'').trim().length>0 && (e.textContent||'').trim().length<=6);
  const out=[];
  for(const el of labels){
    let item=el;
    for(let i=0;i<4&&item;i++){ if(item.querySelector('svg')) break; item=item.parentElement; }
    if(!item||!item.querySelector('svg')) continue;
    const svg=item.querySelector('svg');
    const shapes=[...svg.querySelectorAll('rect,path,circle')].map(x=>x.getAttribute('fill')).filter(Boolean);
    const uniq=[...new Set(shapes)];
    if(!uniq.length) continue;
    out.push(uniq.join('/')+' :: '+getComputedStyle(el).color);
  }
  return [...new Set(out)].slice(0,20);
})()`);

const lines=[];
for(let k=0;k<5;k++){
  await goTab('市场');
  await r.ev(`(() => { const b=[...document.querySelectorAll('[aria-label]')].filter(e=>(e.getAttribute('aria-label')||'')==='切换主题'); if(b[0]) b[0].click(); })()`);
  await new Promise(res=>setTimeout(res,900));
  await goTab('我的');
  const me = await snapshot();
  await goTab('市场');
  const mk = await snapshot();
  lines.push('=== ROUND '+k+' ===');
  lines.push('ME:');
  (me||[]).forEach(x=>lines.push('  '+x));
  lines.push('MK:');
  (mk||[]).forEach(x=>lines.push('  '+x));
}
console.log(lines.join('\n'));
r.proc.kill();
process.exit(0);
