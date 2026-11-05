/** 核验 3：个股五档间距 / 头部光球 / 主题切换 */
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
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
  const shot = async (file) => {
    const r = await send('Page.captureScreenshot', { format:'png' });
    fs.writeFileSync(file, Buffer.from(r.result.data, 'base64'));
  };
  return { proc, ws, send, ev, shot };
}
const out = {};
const r = await launch(9595);
await r.send('Page.navigate', { url: `${RN_URL}/` });
await new Promise(res=>setTimeout(res,20000));
await r.ev(`(() => { try{const el=document.getElementById('root'); if(el){el.style.width='390px';el.style.maxWidth='390px';el.style.height='844px';}}catch(e){} return 'ok'; })()`);

/* 切到暗夜主题 → 检查头部光球 */
await r.ev(`(() => { const t=[...document.querySelectorAll('*')].find(e=>e.getAttribute('aria-label')==='切换主题'); if(t)t.click(); return 'ok'; })()`);
await new Promise(res=>setTimeout(res,1500));
out.afterOneClick = await r.ev(`(() => ({ orbs:[...document.querySelectorAll('svg')].filter(s=>s.querySelector('radialGradient')).length, theme: document.body.getAttribute('data-theme')||null }))()`);
await r.ev(`(() => { const t=[...document.querySelectorAll('*')].find(e=>e.getAttribute('aria-label')==='切换主题'); if(t)t.click(); return 'ok'; })()`);
await new Promise(res=>setTimeout(res,1500));
out.afterTwoClicks = await r.ev(`(() => ({ orbs:[...document.querySelectorAll('svg')].filter(s=>s.querySelector('radialGradient')).length }))()`);
await r.shot(path.join(ROOT, '.audit-theme.png'));

/* 切回白主题 → 进个股详情（腾讯控股） */
await r.ev(`(() => { const t=[...document.querySelectorAll('*')].find(e=>e.getAttribute('aria-label')==='切换主题'); if(t)t.click(); if(t)t.click(); if(t)t.click(); if(t)t.click(); return 'ok'; })()`);
await new Promise(res=>setTimeout(res,1500));
await r.ev(`(() => { window.dispatchEvent(new CustomEvent('hst:set-tab',{detail:'watch'})); return 'ok'; })()`);
await new Promise(res=>setTimeout(res,1500));
await r.ev(`(() => {
  const els=[...document.querySelectorAll('*')].filter(e=>(e.textContent||'').trim()==='腾讯控股');
  els.sort((a,b)=>a.children.length-b.children.length);
  if(els[0]) els[0].click();
  return els.length;
})()`);
await new Promise(res=>setTimeout(res,3000));
out.rnStock = await r.ev(`(() => {
  const root=document.querySelector('[data-testid="route-Detail"]');
  if(!root) return 'NO-ROOT';
  const txt=root.innerText||'';
  return { hasOb: txt.includes('买1')&&txt.includes('卖1'), head: txt.slice(0,80) };
})()`);
out.rnObLayout = await r.ev(`(() => {
  // 找到包含"买1"的最小元素，取其父的 computedStyle
  const els=[...document.querySelectorAll('*')].filter(e=>(e.textContent||'').trim()==='买1');
  if(!els.length) return 'no-买1';
  let node=els[0];
  for(let i=0;i<6 && node;i++){
    const cs=getComputedStyle(node);
    const kids=[...node.children].map(c=>c.getBoundingClientRect());
    if(kids.length===2){
      const gap = kids[1].left - kids[0].right;
      return { level:i, flexDirection:cs.flexDirection, gapPx: Math.round(gap*10)/10, childWidths: kids.map(k=>Math.round(k.width)) };
    }
    node=node.parentElement;
  }
  return 'not-found';
})()`);
await r.shot(path.join(ROOT, '.audit-stock.png'));
r.ws.close(); r.proc.kill();
console.log(JSON.stringify(out, null, 1));
process.exit(0);
