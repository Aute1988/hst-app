import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const proc = spawn(CHROME, ['--headless=new','--disable-gpu','--no-sandbox','--hide-scrollbars','--remote-debugging-port=9530','--window-size=390,844','about:blank'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 2500));
const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9530/json/list')).json();
const page = targets.find((t) => t.type === 'page');
const ws = new WS(page.webSocketDebuggerUrl);
let id = 0; const pending = new Map();
const send = (m, p = {}) => { const i = ++id; ws.send(JSON.stringify({id:i,method:m,params:p})); return new Promise(r=>pending.set(i,r)); };
ws.on('message', (raw) => { const m = JSON.parse(raw.toString()); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
await new Promise((r) => ws.on('open', r));
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width:390, height:844, deviceScaleFactor:2, mobile:true });
const ev = async (e) => (await send('Runtime.evaluate', { expression:e, returnByValue:true })).result?.result?.value;
await send('Page.navigate', { url: `file:///${ROOT.replace(/\\/g,'/')}/20261102.html` });
await new Promise(r=>setTimeout(r,3200));
await ev(`(() => { const app=document.getElementById('app'); app.dataset.theme='white'; document.documentElement.style.setProperty('--z','1'); app.style.width='390px'; app.style.maxWidth='390px'; app.style.height='844px'; app.style.zoom='1'; switchTab('market'); setM('港股'); return 'ok'; })()`);
await new Promise(r=>setTimeout(r,900));
console.log('MARKET:', await ev(`(() => {
  const ic=document.querySelector('.icards');
  const r=ic.getBoundingClientRect();
  const cs=getComputedStyle(ic);
  const blk=ic.closest('.blk'); const br=blk.getBoundingClientRect();
  return JSON.stringify({
    blk:[+br.x.toFixed(1),+br.width.toFixed(1)],
    icards:[+r.x.toFixed(1),+r.width.toFixed(1)], clientW: ic.clientWidth, scrollW: ic.scrollWidth, scrollLeft: ic.scrollLeft,
    pad: cs.paddingLeft+'/'+cs.paddingRight, gap: cs.gap,
    cards:[...ic.children].map(c=>{const cr=c.getBoundingClientRect();return [+cr.x.toFixed(1),+cr.width.toFixed(1),+cr.height.toFixed(1)];}),
  });
})()`));
await ev(`(() => { switchTab('watch'); return 'ok'; })()`);
await new Promise(r=>setTimeout(r,900));
console.log('WATCH:', await ev(`(() => {
  const ic=document.querySelector('.icards');
  if(!ic) return 'no icards';
  const r=ic.getBoundingClientRect(); const cs=getComputedStyle(ic);
  const blk=ic.closest('.blk'); const br=blk.getBoundingClientRect();
  return JSON.stringify({
    blk:[+br.x.toFixed(1),+br.width.toFixed(1)],
    icards:[+r.x.toFixed(1),+r.width.toFixed(1)], clientW: ic.clientWidth, scrollW: ic.scrollWidth, scrollLeft: ic.scrollLeft,
    pad: cs.paddingLeft+'/'+cs.paddingRight, gap: cs.gap,
    cards:[...ic.children].map(c=>{const cr=c.getBoundingClientRect();return [+cr.x.toFixed(1),+cr.width.toFixed(1),+cr.height.toFixed(1)];}),
  });
})()`));
ws.close(); proc.kill(); process.exit(0);
