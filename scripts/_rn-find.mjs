/** 定位 RN 中含「可认购」的元素并输出其祖先链样式 */
import path from 'node:path';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const RN_URL = 'http://localhost:8081';
const NEEDLE = process.argv[2] || '可认购';
const RN_JS = process.argv[3] || '';
const THEME = process.argv[4] || 'white';

const proc = spawn(CHROME, ['--headless=new','--disable-gpu','--no-sandbox','--hide-scrollbars','--remote-debugging-port=9460','--window-size=390,844','about:blank'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 2500));
const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9460/json/list')).json();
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
  if (res.result?.exceptionDetails) return 'ERR ' + (res.result.exceptionDetails.exception?.description || res.result.exceptionDetails.text);
  return res.result?.result?.value;
};
await send('Page.navigate', { url: `${RN_URL}/` });
await new Promise(r=>setTimeout(r,5000));
await ev(`(() => { try { localStorage.setItem('hst.theme', JSON.stringify({name:${JSON.stringify(THEME)},riseFall:'redUp',fontSizeLevel:'normal'})); } catch(e){} return 'ok'; })()`);
await send('Page.navigate', { url: `${RN_URL}/?route=Tabs` });
await new Promise(r=>setTimeout(r,14000));
await ev(`(() => { try{ const el=document.getElementById('root'); if(el){el.style.width='390px';el.style.maxWidth='390px';} }catch(e){} return 'ok'; })()`);
if (RN_JS) { await ev(`(() => { try{ ${RN_JS} }catch(e){} return 'ok'; })()`); await new Promise(r=>setTimeout(r,2000)); }

const out = await ev(`(() => {
  const KEYS=['fontSize','fontWeight','color','backgroundColor','backgroundImage','borderRadius','borderWidth','borderColor','padding','margin','gap','display','flexDirection','flexWrap','width','height','letterSpacing','lineHeight','textAlign','justifyContent','alignItems','gridTemplateColumns','boxShadow'];
  const all=[...document.querySelectorAll('[data-testid="route-Tabs"] *')];
  const hit = all.find(e => (e.textContent||'').trim() === ${JSON.stringify(NEEDLE)});
  if (!hit) return { __error: 'NOT FOUND; hasIPO=' + all.some(e=>(e.textContent||'').includes('可认购')) };
  const chain=[];
  let cur=hit;
  while(cur && cur !== document.body){ chain.unshift(cur); cur=cur.parentElement; }
  return chain.map(el=>{
    const cs=getComputedStyle(el); const r=el.getBoundingClientRect();
    const o={tag:el.tagName.toLowerCase(), cls:(typeof el.className==='string'?el.className:'').slice(0,50),
      rect:[+(r.x).toFixed(1),+(r.y).toFixed(1),+r.width.toFixed(1),+r.height.toFixed(1)]};
    for(const k of KEYS) o[k]=cs[k];
    const t=[...el.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent.trim()).join('');
    if(t) o.text=t;
    return o;
  });
})()`);
fs.writeFileSync(path.join(ROOT, '.tmp-rnfind.json'), JSON.stringify(out, null, 1), 'utf8');
console.log('written');
ws.close(); proc.kill(); process.exit(0);
