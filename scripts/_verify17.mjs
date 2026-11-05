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
  const shot = async (file) => { const r2 = await send('Page.captureScreenshot', { format:'png' }); fs.writeFileSync(file, Buffer.from(r2.result.data, 'base64')); };
  return { proc, ws, send, ev, shot };
}
const out = {};
const r = await launch(9624);
await r.send('Page.navigate', { url: `${RN_URL}/` });
await new Promise(res=>setTimeout(res,22000));
await r.ev(`(() => { const el=document.getElementById('root'); if(el){el.style.width='390px';el.style.maxWidth='390px';}return 'ok'; })()`);
await r.ev(`(() => { const t=[...document.querySelectorAll('[role=tab]')].find(x=>(x.innerText||'').trim()==='我的'); if(t) t.click(); return !!t; })()`);
await new Promise(res=>setTimeout(res,1800));

// 主题名称列表（原型）
const THEMES = ['纯白','浅灰','鎏金','暗夜','白金'];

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
    res.push({ n, fills:[...new Set(shapes)], labelColor: cs.color });
  }
  return res;
})()`);

const readMarketGrid = () => r.ev(`(() => {
  const root=document.querySelector('[data-testid="route-Tabs"]');
  const names=['新股IPO','战略配售','大宗交易','融资融券','资金流向','资金转换','在线客服'];
  const res=[];
  for(const n of names){
    const els=[...root.querySelectorAll('*')].filter(e=>(e.textContent||'').trim()===n && e.children.length===0);
    if(!els[0]) continue;
    let item=els[0];
    for(let i=0;i<4&&item;i++){ if(item.querySelector('svg')) break; item=item.parentElement; }
    const svg=item.querySelector('svg');
    const shapes=svg?[...svg.querySelectorAll('rect,path,circle')].map(x=>x.getAttribute('fill')).filter(Boolean):[];
    const cs=getComputedStyle(els[0]);
    res.push({ n, fills:[...new Set(shapes)], labelColor: cs.color });
  }
  return res;
})()`);

const themes=[];
for(const tn of THEMES){
  // 点击「我的」页主题风格区的对应色块（按顺序）
  const ok = await r.ev(`(() => {
    const root=document.querySelector('[data-testid="route-Tabs"]');
    // 主题风格标题
    const hdr=[...root.querySelectorAll('*')].find(e=>(e.textContent||'').trim()==='主题风格');
    if(!hdr) return 'no-hdr';
    let box=hdr;
    for(let i=0;i<6&&box;i++){ if(box.querySelectorAll('svg').length>=3) break; box=box.parentElement; }
    const sw=[...box.querySelectorAll('svg')].map(s=>s.closest('div'));
    return 'ok';
  })()`);
  themes.push({ tn, ok });
}

// 简化：直接调用 store 的 setTheme 不行。改为按「我的」页主题行顺序点击色块
out.themeRow = await r.ev(`(() => {
  const root=document.querySelector('[data-testid="route-Tabs"]');
  const hdr=[...root.querySelectorAll('*')].find(e=>(e.textContent||'').trim()==='主题风格');
  if(!hdr) return 'no-hdr';
  let box=hdr.parentElement;
  // 找到主题行：包含多个等宽圆角方块的 flex row
  for(let i=0;i<8&&box;i++){
    const kids=[...box.children];
    if(kids.length>=5 && kids.every(k=>k.getBoundingClientRect().width<70 && k.getBoundingClientRect().width>20)) {
      return { count: kids.length, html: kids.map(k=>k.getAttribute('class')).join(' | ') };
    }
    box=box.parentElement;
  }
  return 'no-row';
})()`);
console.log(JSON.stringify(out,null,1));
r.proc.kill();
process.exit(0);
