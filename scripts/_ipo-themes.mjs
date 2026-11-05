/** 精确对比 港股 IPO 卡片（原型 ↔ RN），5 套主题 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const RN_URL = 'http://localhost:8081';
const THEMES = ['white', 'gray', 'gold', 'dark', 'platinum'];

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
  const ipo = document.querySelector('.blk.ipo');
  if (!ipo) return { __err: 'no ipo' };
  const logo = ipo.querySelector('.logo');
  const kv = ipo.querySelector('.kv');
  const cells = [...kv.children].map(c => {
    const cs = getComputedStyle(c);
    const r = c.getBoundingClientRect();
    const b = c.querySelector('b');
    return {
      t: c.textContent.trim(),
      borderBottom: cs.borderBottomWidth + ' ' + cs.borderBottomColor,
      rect: [+r.x.toFixed(1), +r.y.toFixed(1), +r.width.toFixed(1), +r.height.toFixed(1)],
      color: cs.color, fontSize: cs.fontSize,
      bColor: b ? getComputedStyle(b).color : null,
      bWeight: b ? getComputedStyle(b).fontWeight : null,
      bSize: b ? getComputedStyle(b).fontSize : null,
    };
  });
  const ics = getComputedStyle(ipo);
  const lcs = logo ? getComputedStyle(logo) : null;
  const kcs = getComputedStyle(kv);
  return {
    card: { margin: ics.margin, padding: ics.padding, radius: ics.borderRadius, bg: ics.backgroundColor, border: ics.borderWidth+' '+ics.borderColor, shadow: ics.boxShadow.slice(0,90), w: ics.width, h: ics.height },
    logo: lcs ? { w: lcs.width, h: lcs.height, fs: lcs.fontSize, fw: lcs.fontWeight, ls: lcs.letterSpacing, bg: lcs.backgroundImage, color: lcs.color } : null,
    kv: { display: kcs.display, cols: kcs.gridTemplateColumns, gap: kcs.gap, w: kcs.width, h: kcs.height },
    cells,
  };
})()`;

const RN_EXPR = `(() => {
  const all=[...document.querySelectorAll('[data-testid="route-Tabs"] *')];
  const hit = all.find(e => (e.textContent||'').trim() === '可申购');
  if (!hit) return { __err: 'not found' };
  // 卡片 = 命中元素往上找含 'IPO' 且为 flex row 的容器
  let card = hit;
  while (card && !(getComputedStyle(card).display==='flex' && getComputedStyle(card).flexDirection==='row' && getComputedStyle(card).paddingTop==='10px')) card = card.parentElement;
  if (!card) return { __err: 'card not found' };
  const logo = card.querySelector('svg');
  // kv = card 的第 2 个子元素
  const kv = card.children[1];
  const cells = [...kv.querySelectorAll('*')].filter(c=>{
    const cs=getComputedStyle(c);
    return cs.display==='flex' && cs.justifyContent==='space-between';
  }).map(c => {
    const cs=getComputedStyle(c); const r=c.getBoundingClientRect();
    const ts=[...c.children].filter(x=>x.tagName==='DIV');
    const b=ts[1];
    const lbl=ts[0];
    return {
      t: c.textContent.trim(),
      borderBottom: cs.borderBottomWidth+' '+cs.borderBottomColor,
      rect: [+r.x.toFixed(1), +r.y.toFixed(1), +r.width.toFixed(1), +r.height.toFixed(1)],
      color: lbl?getComputedStyle(lbl).color:cs.color, fontSize: lbl?getComputedStyle(lbl).fontSize:cs.fontSize,
      bColor: b?getComputedStyle(b).color:null, bWeight: b?getComputedStyle(b).fontWeight:null, bSize: b?getComputedStyle(b).fontSize:null,
    };
  });
  const ics=getComputedStyle(card);
  const kcs=getComputedStyle(kv);
  return {
    card: { margin: ics.margin, padding: ics.padding, radius: ics.borderRadius, bg: ics.backgroundColor, border: ics.borderWidth+' '+ics.borderColor, shadow: ics.boxShadow.slice(0,90), w: ics.width, h: ics.height },
    logo: logo ? { w: getComputedStyle(logo).width, h: getComputedStyle(logo).height } : null,
    kv: { display: kcs.display, cols: kcs.gridTemplateColumns, gap: kcs.gap, w: kcs.width, h: kcs.height },
    cells,
  };
})()`;

const out = {};
/* 原型 */
{
  const p = await launch(9470);
  await p.send('Page.navigate', { url: `file:///${ROOT.replace(/\\/g,'/')}/20261102.html` });
  await new Promise(r=>setTimeout(r,3200));
  await p.ev(`(() => { const app=document.getElementById('app'); document.documentElement.style.setProperty('--z','1'); app.style.width='390px'; app.style.maxWidth='390px'; app.style.height='844px'; app.style.zoom='1'; switchTab('market'); setM('港股'); return 'ok'; })()`);
  for (const th of THEMES) {
    await p.ev(`(() => { document.getElementById('app').dataset.theme=${JSON.stringify(th)}; return 'ok'; })()`);
    await new Promise(r=>setTimeout(r,500));
    out['proto-'+th] = await p.ev(PROTO_EXPR);
  }
  p.ws.close(); p.proc.kill();
}
/* RN */
{
  const r = await launch(9471);
  await r.send('Page.navigate', { url: `${RN_URL}/` });
  await new Promise(res=>setTimeout(res,5000));
  await r.ev(`(() => { try{ localStorage.setItem('hst.theme', JSON.stringify({name:'white',riseFall:'redUp',fontSizeLevel:'normal'})); }catch(e){} return 'ok'; })()`);
  await r.send('Page.navigate', { url: `${RN_URL}/?route=Tabs` });
  await new Promise(res=>setTimeout(res,14000));
  await r.ev(`(() => { try{ const el=document.getElementById('root'); if(el){el.style.width='390px';el.style.maxWidth='390px';} }catch(e){} return 'ok'; })()`);
  await r.ev(`(() => { const tabs=[...document.querySelectorAll('[role=tab]')]; const t=tabs.find(x=>x.getAttribute('aria-label')==='港股'); if(t)t.click(); return 'ok'; })()`);
  await new Promise(res=>setTimeout(res,2000));
  for (const th of THEMES) {
    await r.ev(`(() => { try{ localStorage.setItem('hst.theme', JSON.stringify({name:${JSON.stringify(th)},riseFall:'redUp',fontSizeLevel:'normal'})); }catch(e){} return 'ok'; })()`);
    await r.send('Page.reload');
    await new Promise(res=>setTimeout(res,11000));
    await r.ev(`(() => { try{ const el=document.getElementById('root'); if(el){el.style.width='390px';el.style.maxWidth='390px';} }catch(e){} return 'ok'; })()`);
    await r.ev(`(() => { const tabs=[...document.querySelectorAll('[role=tab]')]; const t=tabs.find(x=>x.getAttribute('aria-label')==='港股'); if(t)t.click(); return 'ok'; })()`);
    await new Promise(res=>setTimeout(res,1800));
    out['rn-'+th] = await r.ev(RN_EXPR);
  }
  r.ws.close(); r.proc.kill();
}
fs.writeFileSync(path.join(ROOT, '.tmp-ipo-theme.json'), JSON.stringify(out, null, 1), 'utf8');
console.log(JSON.stringify(out, null, 1));
process.exit(0);
