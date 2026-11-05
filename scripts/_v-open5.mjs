import { spawn } from 'node:child_process';
const PORT = 9404;
const chrome = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const proc = spawn(chrome, ['--headless=new','--disable-gpu','--no-sandbox','--hide-scrollbars',`--remote-debugging-port=${PORT}`,'--window-size=390,844','about:blank'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 2500));
const { default: WS } = await import('ws');
const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
const ws = new WS(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
let id = 0; const pending = new Map();
const send = (m, p = {}) => { const i = ++id; ws.send(JSON.stringify({ id: i, method: m, params: p })); return new Promise((r) => pending.set(i, r)); };
const ev = async (e) => (await send('Runtime.evaluate', { expression: e, returnByValue: true })).result?.result?.value;
ws.on('message', (raw) => { const m = JSON.parse(raw.toString()); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
await new Promise((r) => ws.on('open', r));
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.navigate', { url: 'http://localhost:8082/' });
await new Promise((r) => setTimeout(r, 13000));
await ev(`window.dispatchEvent(new CustomEvent('hst:set-tab',{detail:'open'})); 'ok'`);
await new Promise((r) => setTimeout(r, 3500));
console.log(await ev(`(() => {
  const out=[];
  const svgs=[...document.querySelectorAll('svg')].map(s=>{const r=s.getBoundingClientRect(); return 'svg w='+Math.round(r.width)+' h='+Math.round(r.height)+' x='+Math.round(r.left)+' y='+Math.round(r.top)+' vb='+s.getAttribute('viewBox');});
  out.push(svgs.slice(0,6).join('\\n'));
  const imgs=[...document.querySelectorAll('img')].map(i=>{const r=i.getBoundingClientRect(); return 'img '+(i.src||'').slice(-18)+' w='+Math.round(r.width)+' h='+Math.round(r.height)+' y='+Math.round(r.top)+' nat='+i.naturalWidth+'x'+i.naturalHeight;});
  out.push(imgs.join('\\n'));
  // 根容器链
  const t=[...document.querySelectorAll('*')].find(e=>e.children.length===0&&(e.textContent||'').includes('一键联系客服'));
  let el=t; for(let i=0;i<8&&el;i++){ const r=el.getBoundingClientRect(); out.push('chain '+el.tagName+' w='+Math.round(r.width)+' h='+Math.round(r.height)+' y='+Math.round(r.top)); el=el.parentElement; }
  return out.join('\\n');
})()`));
proc.kill(); process.exit(0);
