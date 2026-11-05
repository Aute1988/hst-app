/** 对比 市场页 指数卡行 + 宫格（原型 ↔ RN） */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const RN_URL = 'http://localhost:8081';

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
    const res = await send('Runtime.evaluate', { expression:e, returnByValue:true });
    if (res.result?.exceptionDetails) return { __err: res.result.exceptionDetails.exception?.description };
    return res.result?.result?.value;
  };
  return { proc, ws, send, ev };
}

const PROTO_EXPR = `(() => {
  const ic = document.querySelector('.icards');
  const cards = [...ic.children].map(c=>{const r=c.getBoundingClientRect();return [+r.x.toFixed(1),+r.width.toFixed(1),+r.height.toFixed(1)];});
  const ics = getComputedStyle(ic);
  const grid = document.querySelector('.grid');
  const gis = [...grid.children].map(c=>{const r=c.getBoundingClientRect();return [+r.x.toFixed(1),+r.width.toFixed(1),+r.height.toFixed(1)];});
  const gs = getComputedStyle(grid);
  const blk = ic.closest('.blk');
  const br = blk.getBoundingClientRect();
  return { icardsRect:[+ic.getBoundingClientRect().x.toFixed(1), +ic.getBoundingClientRect().width.toFixed(1)], icardsPad: ics.padding, icardsGap: ics.gap, icardsOverflowX: ics.overflowX, scrollLeft: ic.scrollLeft, cards,
    gridRect:[+grid.getBoundingClientRect().x.toFixed(1),+grid.getBoundingClientRect().width.toFixed(1)], gridPad: gs.padding, gridRowGap: gs.rowGap, gridColGap: gs.columnGap, gis,
    blkRect:[+br.x.toFixed(1),+br.width.toFixed(1)] };
})()`;

const RN_EXPR = `(() => {
  const all = [...document.querySelectorAll('[data-testid="route-Tabs"] *')];
  // 指数卡：找 scrollX > 0 且 scrollWidth > clientWidth 的横向容器
  let sc=null;
  for (const e of all) { if (e.scrollWidth > e.clientWidth+5 && getComputedStyle(e).overflowX!=='visible' && e.getBoundingClientRect().height<200 && e.getBoundingClientRect().height>40) { sc=e; break; } }
  if(!sc) return {__err:'no hscroll'};
  const cards=[...sc.children].map(c=>{const r=c.getBoundingClientRect();return [+r.x.toFixed(1),+r.width.toFixed(1),+r.height.toFixed(1)];});
  const ics=getComputedStyle(sc);
  const cont=getComputedStyle(sc.firstElementChild);
  // 宫格：4 个 90 宽的图标
  const grid = all.find(e=>e.getBoundingClientRect().height>60 && e.getBoundingClientRect().height<120 && e.children.length===4 && getComputedStyle(e).display==='flex');
  let gridInfo=null;
  if(grid){const gs=getComputedStyle(grid);const r=grid.getBoundingClientRect();
    gridInfo={rect:[+r.x.toFixed(1),+r.width.toFixed(1),+r.height.toFixed(1)],pad:gs.padding,rowGap:gs.rowGap,colGap:gs.columnGap,
      gis:[...grid.children].map(c=>{const cr=c.getBoundingClientRect();return [+cr.x.toFixed(1),+cr.width.toFixed(1),+cr.height.toFixed(1)];})};}
  return { icardsRect:[+sc.getBoundingClientRect().x.toFixed(1),+sc.getBoundingClientRect().width.toFixed(1)], icardsPad: ics.padding, icardsGap: cont.gap, cards, scrollLeft: sc.scrollLeft, gridInfo };
})()`;

const out = {};
{
  const p = await launch(9510);
  await p.send('Page.navigate', { url: `file:///${ROOT.replace(/\\/g,'/')}/20261102.html` });
  await new Promise(r=>setTimeout(r,3200));
  await p.ev(`(() => { const app=document.getElementById('app'); app.dataset.theme='white'; document.documentElement.style.setProperty('--z','1'); app.style.width='390px'; app.style.maxWidth='390px'; app.style.height='844px'; app.style.zoom='1'; switchTab('market'); setM('港股'); return 'ok'; })()`);
  await new Promise(r=>setTimeout(r,900));
  out.proto = await p.ev(PROTO_EXPR);
  p.ws.close(); p.proc.kill();
}
{
  const r = await launch(9511);
  await r.send('Page.navigate', { url: `${RN_URL}/` });
  await new Promise(res=>setTimeout(res,5000));
  await r.ev(`(() => { try{ localStorage.setItem('hst.theme', JSON.stringify({name:'white',riseFall:'redUp',fontSizeLevel:'normal'})); }catch(e){} return 'ok'; })()`);
  await r.send('Page.navigate', { url: `${RN_URL}/?route=Tabs` });
  await new Promise(res=>setTimeout(res,14000));
  await r.ev(`(() => { try{ const el=document.getElementById('root'); if(el){el.style.width='390px';el.style.maxWidth='390px';} }catch(e){} return 'ok'; })()`);
  await r.ev(`(() => { const tabs=[...document.querySelectorAll('[role=tab]')]; const t=tabs.find(x=>x.getAttribute('aria-label')==='港股'); if(t)t.click(); return 'ok'; })()`);
  await new Promise(res=>setTimeout(res,2000));
  out.rn = await r.ev(RN_EXPR);
  r.ws.close(); r.proc.kill();
}
fs.writeFileSync(path.join(ROOT, '.tmp-mkt-idx.json'), JSON.stringify(out, null, 1), 'utf8');
console.log(JSON.stringify(out, null, 1));
process.exit(0);
