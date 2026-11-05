import { spawn } from 'node:child_process';
const PORT = 9397;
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
await send('Page.addScriptToEvaluateOnNewDocument', { source: "try{localStorage.setItem('hst.theme',JSON.stringify({name:'dark',riseFall:'redUp',fontSizeLevel:'normal'}))}catch(e){}" });
await send('Page.navigate', { url: 'http://localhost:8082/' });
await new Promise((r) => setTimeout(r, 11000));
await ev("window.dispatchEvent(new CustomEvent('hst:set-tab',{detail:'news'})); 'ok'");
await new Promise((r) => setTimeout(r, 3000));
console.log('=== NEWS TEXT ===');
console.log((await ev(`(() => { const r = document.querySelector('[data-testid="route-News"]'); return r ? (r.innerText||'').slice(0,600) : 'NO-ROUTE-NEWS'; })()`)));
console.log('=== TAGS ===');
console.log(await ev(`(() => {
  const out = [];
  const all = [...document.querySelectorAll('*')];
  for (const t of ['特朗普媒体科技集团','南方沙特','穆迪','标普500指数']) {
    const els = all.filter((e) => e.children.length === 0 && (e.textContent||'').trim() === t);
    if (!els.length) { out.push(t + ' NOT FOUND'); continue; }
    const e = els[0];
    const cs = getComputedStyle(e);
    out.push(t + ' | color=' + cs.color + ' | bg=' + getComputedStyle(e.parentElement).backgroundColor);
  }
  return out.join('\\n');
})()`));
console.log('=== MORE ICON ===');
console.log(await ev(`(() => {
  const svgs = [...document.querySelectorAll('svg')].filter(s => (s.getAttribute('viewBox')||'') === '0 0 28 24');
  if (!svgs.length) return 'NO MORE SVG';
  const s = svgs[0];
  const paths = [...s.querySelectorAll('path')].map(p => 'fill=' + (p.getAttribute('fill')||getComputedStyle(p).fill) + ' stroke=' + (p.getAttribute('stroke')||getComputedStyle(p).stroke));
  const b = s.getBoundingClientRect();
  return paths.join(' | ') + ' || rect=' + Math.round(b.left) + ',' + Math.round(b.top) + ' ' + Math.round(b.width) + 'x' + Math.round(b.height);
})()`));
proc.kill(); process.exit(0);
