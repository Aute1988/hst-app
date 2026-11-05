/** 定点核验：本次修复项 */
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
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
import fs from 'node:fs';

const out = {};

/* ---------- RN ---------- */
{
  const r = await launch(9580);
  await r.send('Page.navigate', { url: `${RN_URL}/` });
  await new Promise(res=>setTimeout(res,20000));
  await r.ev(`(() => { try{ const el=document.getElementById('root'); if(el){el.style.width='390px';el.style.maxWidth='390px';el.style.height='844px';} }catch(e){} return document.body.innerText.slice(0,300); })()`).then(v=>out.rnLoaded = v);

  // Tab 栏文字与图标
  out.rnTabbar = await r.ev(`(() => {
    const tabs=[...document.querySelectorAll('[role=tab]')];
    return tabs.map(t=>({label:t.getAttribute('aria-label'), txt:(t.innerText||'').trim()}));
  })()`);

  // 我的页宫格配色
  await r.ev(`(() => { window.dispatchEvent(new CustomEvent('hst:set-tab',{detail:'me'})); return 'ok'; })()`);
  await new Promise(res=>setTimeout(res,1500));
  out.rnMe = await r.ev(`(() => {
    const root=document.querySelector('[data-testid="route-Tabs"]');
    const txt=(root.innerText||'');
    return { hasMe: txt.includes('我的资金')&&txt.includes('在线客服') };
  })()`);

  // 搜索框 outline
  await r.ev(`(() => { window.dispatchEvent(new CustomEvent('hst:set-tab',{detail:'market'})); return 'ok'; })()`);
  await new Promise(res=>setTimeout(res,1200));
  out.rnSearchInput = await r.ev(`(() => {
    const inp=document.querySelector('input');
    if(!inp) return 'no-input';
    const cs=getComputedStyle(inp);
    return { outlineWidth: cs.outlineWidth, outlineStyle: cs.outlineStyle };
  })()`);

  await r.shot(path.join(ROOT, '.audit-market.png'));

  // 详情页五档间距
  await r.ev(`(() => { const t=[...document.querySelectorAll('*')].find(e=>(e.textContent||'').trim()==='上证指数'); if(t)t.click(); return 'ok'; })()`);
  await new Promise(res=>setTimeout(res,2500));
  out.rnDetail = await r.ev(`(() => {
    const root=document.querySelector('[data-testid="route-Detail"]');
    if(!root) return 'no-detail';
    const txt=(root.innerText||'');
    return { hasOb: txt.includes('买1')&&txt.includes('卖1') };
  })()`);
  await r.shot(path.join(ROOT, '.audit-detail.png'));

  r.ws.close(); r.proc.kill();
}

/* ---------- 原型 ---------- */
{
  const p = await launch(9581);
  await p.send('Page.navigate', { url: `file:///${ROOT.replace(/\\/g,'/')}/20261102.html?nosplash=1` });
  await new Promise(r=>setTimeout(r,3500));
  await p.ev(`(() => { const app=document.getElementById('app'); document.documentElement.style.setProperty('--z','1'); app.style.width='390px'; app.style.maxWidth='390px'; app.style.height='844px'; return 'ok'; })()`);
  out.protoTabbar = await p.ev(`(() => [...document.querySelectorAll('#tabbar .tb')].map(t=>({txt:t.innerText.trim(), color:getComputedStyle(t).color})))()`);
  await p.ev(`(() => { switchTab('me'); return 'ok'; })()`);
  await new Promise(r=>setTimeout(r,800));
  out.protoMeGrid = await p.ev(`(() => {
    const gi=document.querySelector('.mgrid .gi');
    const svg=gi.querySelector('svg');
    return { color:getComputedStyle(gi).color, svgColor: svg?getComputedStyle(svg).color:null };
  })()`);
  await p.ev(`(() => { switchTab('market'); return 'ok'; })()`);
  await new Promise(r=>setTimeout(r,600));
  await p.ev(`(() => { openDetail('SH'); return 'ok'; })()`);
  await new Promise(r=>setTimeout(r,900));
  out.protoOb = await p.ev(`(() => { const ob=document.querySelector('.ob'); return ob?{gap:getComputedStyle(ob).gap}:null; })()`);
  p.ws.close(); p.proc.kill();
}
console.log(JSON.stringify(out, null, 1));
process.exit(0);
