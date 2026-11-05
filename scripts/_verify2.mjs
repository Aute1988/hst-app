/** 定点核验 2：tab 图标配色 / 五档间距 / 搜索框 outline / 我的宫格配色 */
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
const r = await launch(9590);
await r.send('Page.navigate', { url: `${RN_URL}/` });
await new Promise(res=>setTimeout(res,20000));
await r.ev(`(() => { try{const el=document.getElementById('root'); if(el){el.style.width='390px';el.style.maxWidth='390px';el.style.height='844px';}}catch(e){} return 'ok'; })()`);

/* 1. 底部 tab 图标 SVG 主填充色（选中 vs 未选中） */
out.rnTabIcons = await r.ev(`(() => {
  const tabs=[...document.querySelectorAll('[role=tab]')].filter(t=>/^(市场|自选|开户|动态|我的)$/.test((t.innerText||'').trim()));
  return tabs.map(t=>{
    const svg=t.querySelector('svg');
    const shapes=svg?[...svg.querySelectorAll('rect,circle,path')].map(s=>s.getAttribute('fill')||getComputedStyle(s).fill):[];
    return { label:(t.innerText||'').trim(), textColor:getComputedStyle(t).color, fills:shapes.slice(0,3) };
  });
})()`);

/* 2. 头部右上角光球 —— 是否渐变 */
out.rnHeaderOrb = await r.ev(`(() => {
  const svgs=[...document.querySelectorAll('svg')].filter(s=>s.querySelector('radialGradient'));
  return { count: svgs.length, ids: svgs.map(s=>s.querySelector('radialGradient').getAttribute('id')) };
})()`);

/* 3. 进入详情页（点指数卡） */
await r.ev(`(() => {
  const cards=[...document.querySelectorAll('*')].filter(e=>(e.textContent||'').trim()==='上证指数');
  // 取最短的（卡片标题本身）
  cards.sort((a,b)=>a.children.length-b.children.length);
  if(cards[0]) cards[0].click();
  return cards.length;
})()`);
await new Promise(res=>setTimeout(res,3000));
out.rnDetailUrl = await r.ev(`(() => location.href)()`);
out.rnDetailText = await r.ev(`(() => { const root=document.querySelector('[data-testid="route-Detail"]'); return root? (root.innerText||'').slice(0,200):'NO-ROOT'; })()`);
await r.shot(path.join(ROOT, '.audit-detail.png'));

/* 4. 搜索框 outline */
await r.ev(`(() => { window.dispatchEvent(new CustomEvent('hst:set-tab',{detail:'market'})); return 'ok'; })()`);
await new Promise(res=>setTimeout(res,1200));
await r.ev(`(() => { const t=[...document.querySelectorAll('*')].find(e=>(e.getAttribute('aria-label')==='搜索')); if(t)t.click(); return 'ok'; })()`);
await new Promise(res=>setTimeout(res,2000));
out.rnSearch = await r.ev(`(() => {
  const inp=document.querySelector('input');
  if(!inp) return 'no-input';
  inp.focus();
  const cs=getComputedStyle(inp);
  return { outlineWidth: cs.outlineWidth, outlineStyle: cs.outlineStyle, border: cs.border };
})()`);
await r.shot(path.join(ROOT, '.audit-search.png'));
r.ws.close(); r.proc.kill();

console.log(JSON.stringify(out, null, 1));
process.exit(0);
