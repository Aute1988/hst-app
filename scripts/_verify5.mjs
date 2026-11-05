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
const r = await launch(9611);
await r.send('Page.navigate', { url: `${RN_URL}/` });
await new Promise(res=>setTimeout(res,22000));
await r.ev(`(() => { const el=document.getElementById('root'); if(el){el.style.width='390px';el.style.maxWidth='390px';el.style.height='844px';el.style.overflow='hidden';}return 'ok'; })()`);

const gridLabels = () => r.ev(`(() => {
  const root=document.querySelector('[data-testid="route-Market"]')||document.body;
  const txt=root.innerText||'';
  const names=['新股IPO','我的新股','战略配售','大宗交易','融资融券','资金流向','资金转换','在线客服','盘前盘后榜'];
  const found=names.filter(n=>txt.includes(n));
  return found;
})()`);

// 找到市场页三个 tab
const clickTab = async (label) => {
  await r.ev(`(() => {
    const els=[...document.querySelectorAll('*')].filter(e=>(e.textContent||'').trim()==='${label}');
    els.sort((a,b)=>a.children.length-b.children.length);
    if(els[0]) els[0].click();
    return els.length;
  })()`);
  await new Promise(res=>setTimeout(res,1200));
};

for (const tab of ['A股','港股','美股']) {
  await clickTab(tab);
  out['tab_'+tab] = await gridLabels();
}

// 底部导航图标色
out.tabbar = await r.ev(`(() => {
  const els=[...document.querySelectorAll('[role=tab]')];
  return els.map(e=>{
    const svg=e.querySelector('svg');
    const rects=svg?[...svg.querySelectorAll('rect,path,circle')].map(n=>n.getAttribute('fill')||n.getAttribute('stroke')):[];
    const label=(e.innerText||'').trim();
    return {label, fills:[...new Set(rects)]};
  });
})()`);

// 主题切换（调色板）后的 tabbar
await r.ev(`(() => {
  const btns=[...document.querySelectorAll('*')].filter(e=>e.getAttribute('title')==='切换主题'||(e.getAttribute('title')||'').includes('切换主题'));
  if(btns[0]) btns[0].click();
  return btns.length;
})()`);
await new Promise(res=>setTimeout(res,900));
out.tabbarAfterTheme = await r.ev(`(() => {
  const els=[...document.querySelectorAll('[role=tab]')];
  return els.map(e=>{
    const svg=e.querySelector('svg');
    const rects=svg?[...svg.querySelectorAll('rect,path,circle')].map(n=>n.getAttribute('fill')||n.getAttribute('stroke')):[];
    return {label:(e.innerText||'').trim(), fills:[...new Set(rects)]};
  });
})()`);

await r.shot(path.join(ROOT, 'scripts', '_shot-market.png'));
console.log(JSON.stringify(out, null, 1));
r.proc.kill();
process.exit(0);
