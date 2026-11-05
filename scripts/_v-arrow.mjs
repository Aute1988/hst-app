import { spawn } from 'node:child_process';
const PORT = 9406;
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
await new Promise((r) => setTimeout(r, 12000));
await ev(`window.dispatchEvent(new CustomEvent('hst:set-tab',{detail:'watch'})); 'ok'`);
await new Promise((r) => setTimeout(r, 3500));
console.log(await ev(`(() => {
  const all=[...document.querySelectorAll('*')];
  const t=all.find(e=>e.children.length===0 && (e.textContent||'').trim()==='最新价');
  if(!t) return 'NO-TEXT';
  const svg=t.parentElement.querySelector('svg');
  const chain=[]; let el=svg;
  for(let i=0;i<4&&el;i++){ chain.push(el.tagName+' transform='+getComputedStyle(el).transform+' inline='+(el.getAttribute('style')||'')); el=el.parentElement; }
  return chain.join('\\n');
})()`));
console.log('--- click 最新价 ---');
console.log(await ev(`(() => {
  const all=[...document.querySelectorAll('*')];
  const t=all.find(e=>e.children.length===0 && (e.textContent||'').trim()==='最新价');
  t.parentElement.click();
  return 'clicked';
})()`));
await new Promise((r) => setTimeout(r, 1200));
console.log(await ev(`(() => {
  const all=[...document.querySelectorAll('*')];
  const t=all.find(e=>e.children.length===0 && (e.textContent||'').trim()==='最新价');
  const svg=t.parentElement.querySelector('svg');
  const chain=[]; let el=svg;
  for(let i=0;i<4&&el;i++){ chain.push(el.tagName+' transform='+getComputedStyle(el).transform); el=el.parentElement; }
  return chain.join('\\n');
})()`));
proc.kill(); process.exit(0);
