/** 对比原型 ↔ RN 的页面纯文本序列 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const arg = (k, d) => {
  const i = argv.indexOf(`--${k}`);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d;
};
const PROTO_FILE = arg('proto-file', '20261102.html');
const PROTO_EXPR = arg('proto-expr', '');
const PROTO_SEL = arg('proto-sel', '#marketBody');
const RN_ROUTE = arg('rn-route', 'Tabs');
const RN_JS = arg('rn-js', '');
const THEME = arg('theme', 'white');
const RN_URL = arg('rn-url', 'http://localhost:8081');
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
  const ev = async (e) => {
    const res = await send('Runtime.evaluate', { expression:e, returnByValue:true });
    if (res.result?.exceptionDetails) return 'ERR ' + res.result.exceptionDetails.text;
    return res.result?.result?.value;
  };
  return { proc, ws, send, ev };
}

const TEXTS = (sel) => `(() => {
  const root = document.querySelector(${JSON.stringify(sel)});
  if (!root) return 'NO_ROOT';
  const out = [];
  const walk = (el) => {
    const txt = [...el.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent.trim()).join(' ').trim();
    if (txt) out.push(txt);
    for (const c of el.children) walk(c);
  };
  walk(root);
  return JSON.stringify(out);
})()`;

const p = await launch(9450);
await p.send('Page.navigate', { url: `file:///${ROOT.replace(/\\/g,'/')}/${PROTO_FILE}` });
await new Promise(r=>setTimeout(r,3200));
await p.ev(`(() => { const app=document.getElementById('app'); app.dataset.theme=${JSON.stringify(THEME)}; document.documentElement.style.setProperty('--z','1'); app.style.width='390px'; app.style.maxWidth='390px'; app.style.height='844px'; app.style.zoom='1'; try{ ${PROTO_EXPR}; }catch(e){} return 'ok'; })()`);
await new Promise(r=>setTimeout(r,900));
const ptxt = await p.ev(TEXTS(PROTO_SEL));
p.ws.close(); p.proc.kill();

const r = await launch(9451);
await r.send('Page.navigate', { url: `${RN_URL}/` });
await new Promise(res=>setTimeout(res,5000));
await r.ev(`(() => { try { localStorage.setItem('hst.theme', JSON.stringify({name:${JSON.stringify(THEME)},riseFall:'redUp',fontSizeLevel:'normal'})); } catch(e){} return 'ok'; })()`);
await r.send('Page.navigate', { url: `${RN_URL}/?route=${encodeURIComponent(RN_ROUTE)}` });
await new Promise(res=>setTimeout(res,14000));
await r.ev(`(() => { try{ const el=document.getElementById('root'); if(el){el.style.width='390px';el.style.maxWidth='390px';} }catch(e){} return 'ok'; })()`);
if (RN_JS) { await r.ev(`(() => { try{ ${RN_JS} }catch(e){} return 'ok'; })()`); await new Promise(res=>setTimeout(res,2000)); }
const rtxt = await r.ev(TEXTS(`[data-testid="route-${RN_ROUTE}"]`));
r.ws.close(); r.proc.kill();

const P = typeof ptxt==='string' && ptxt.startsWith('[') ? JSON.parse(ptxt) : ptxt;
const R = typeof rtxt==='string' && rtxt.startsWith('[') ? JSON.parse(rtxt) : rtxt;
const max = Math.max(P.length, R.length);
console.log('IDX | PROTO | RN');
for (let i=0;i<max;i++){
  const a = P[i] ?? '';
  const b = R[i] ?? '';
  const mark = a===b ? '  ' : '≠ ';
  console.log(`${mark}${String(i).padStart(3)} | ${a.slice(0,44).padEnd(44)} | ${b.slice(0,44)}`);
}
process.exit(0);
