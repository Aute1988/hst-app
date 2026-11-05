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
  return { proc, ws, send, ev };
}
const out = {};
const r = await launch(9612);
await r.send('Page.navigate', { url: `${RN_URL}/` });
await new Promise(res=>setTimeout(res,22000));
await r.ev(`(() => { const el=document.getElementById('root'); if(el){el.style.width='390px';el.style.maxWidth='390px';}return 'ok'; })()`);

const clickTab = async (label) => {
  await r.ev(`(() => {
    const els=[...document.querySelectorAll('*')].filter(e=>(e.textContent||'').trim()==='${label}');
    els.sort((a,b)=>a.children.length-b.children.length);
    if(els[0]) els[0].click();
    return els.length;
  })()`);
  await new Promise(res=>setTimeout(res,1200));
};
// 读取宫格：找包含 4 个 icon 的 grid 容器 —— 用「网格项」= 有 svg 的最小可点击单元
const readGrid = () => r.ev(`(() => {
  const root=document.querySelector('[data-testid="route-Tabs"]');
  if(!root) return 'NO-ROOT';
  const all=[...root.querySelectorAll('*')];
  // 宫格容器 = 包含 >=4 个直接子元素且子元素都含 svg 的 View
  let grid=null;
  for(const e of all){
    const kids=[...e.children].filter(k=>k.querySelector('svg'));
    if(kids.length>=4 && kids.length===e.children.length) { grid=e; break; }
  }
  if(!grid) return 'NO-GRID';
  return [...grid.children].map(c=>(c.innerText||'').trim()).filter(Boolean);
})()`);

for (const tab of ['A股','港股','美股']) {
  await clickTab(tab);
  out['grid_'+tab] = await readGrid();
}
// 指数卡
const readIdx = () => r.ev(`(() => {
  const root=document.querySelector('[data-testid="route-Tabs"]');
  if(!root) return 'NO';
  const names=['上证指数','深证成指','创业板指','科创50','恒生指数','恒指当月期货','恒生科技指数','国企指数','道琼斯指数','纳斯达克指数','标普500指数'];
  const t=root.innerText||'';
  return names.filter(n=>t.includes(n));
})()`);
for (const tab of ['A股','港股','美股']) {
  await clickTab(tab);
  out['idx_'+tab] = await readIdx();
}
console.log(JSON.stringify(out, null, 1));
r.proc.kill();
process.exit(0);

