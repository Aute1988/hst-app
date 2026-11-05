import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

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
  const ev = async (e) => (await send('Runtime.evaluate', { expression:e, returnByValue:true })).result?.result?.value;
  return { proc, ws, send, ev };
}

/* ---------- 原型 ---------- */
const p = await launch(9410);
await p.send('Page.navigate', { url: `file:///${ROOT.replace(/\\/g,'/')}/20261102.html` });
await new Promise(r=>setTimeout(r,3000));
await p.ev(`(() => { const app=document.getElementById('app'); document.documentElement.style.setProperty('--z','1'); app.style.width='390px'; app.style.maxWidth='390px'; app.style.height='844px'; app.style.zoom='1'; switchTab('me'); return 'ok'; })()`);
await new Promise(r=>setTimeout(r,600));
console.log('=== PROTO swatches ===');
console.log(await p.ev(`(() => {
  const sw = document.querySelector('.sw');
  if (!sw) return 'NO .sw';
  return JSON.stringify([...sw.children].map(d => {
    const i = d.querySelector('i');
    const cs = getComputedStyle(i);
    const r = i.getBoundingClientRect();
    const label = d.childNodes[1];
    const lcs = getComputedStyle(d);
    return {
      on: d.classList.contains('on'),
      w: cs.width, h: cs.height, br: cs.borderRadius,
      borderW: cs.borderWidth, borderColor: cs.borderColor,
      bg: cs.backgroundImage.slice(0,120),
      shadow: cs.boxShadow,
      rect: [r.x, r.y, r.width, r.height].map(n=>+n.toFixed(1)),
      labelColor: lcs.color, labelWeight: lcs.fontWeight,
      gap: cs.gap, marginTop: cs.marginTop,
    };
  }), null, 1);
})()`));
await p.ws.close(); p.proc.kill();

/* ---------- RN ---------- */
const r = await launch(9411);
await r.send('Page.navigate', { url: 'http://localhost:8081/?route=Tabs' });
await new Promise(res=>setTimeout(res,13000));
await r.ev(`(() => { try { const el=document.getElementById('root'); if(el){el.style.width='390px';el.style.maxWidth='390px';} } catch(e){} 
  const tabs=[...document.querySelectorAll('[role=tab]')]; const t=tabs.find(x=>(x.textContent||'').includes('我的')); if(t) t.click(); return 'ok'; })()`);
await new Promise(res=>setTimeout(res,1500));
console.log('=== RN swatches ===');
console.log(await r.ev(`(() => {
  const root = document.querySelector('[data-testid="route-Tabs"]');
  // 找 44x44 的方块
  const cands = [...root.querySelectorAll('div')].filter(e => {
    const r = e.getBoundingClientRect();
    return Math.abs(r.width-44)<1.5 && Math.abs(r.height-44)<1.5;
  });
  if (!cands.length) return 'NO 44x44';
  return JSON.stringify(cands.map(e => {
    const cs = getComputedStyle(e);
    const r = e.getBoundingClientRect();
    const inner = e.firstElementChild ? getComputedStyle(e.firstElementChild) : null;
    return {
      borderW: cs.borderWidth, borderColor: cs.borderColor, br: cs.borderRadius,
      shadow: cs.boxShadow, bg: cs.backgroundImage.slice(0,140),
      rect: [r.x,r.y,r.width,r.height].map(n=>+n.toFixed(1)),
      innerBg: inner ? inner.backgroundImage.slice(0,140) : null,
      innerBr: inner ? inner.borderRadius : null,
    };
  }), null, 1);
})()`));
await r.ws.close(); r.proc.kill();
process.exit(0);
