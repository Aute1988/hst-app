import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const THEMES = ['white','gray','gold','dark','platinum'];
const proc = spawn(CHROME, ['--headless=new','--disable-gpu','--no-sandbox','--hide-scrollbars','--remote-debugging-port=9407','--window-size=390,844','about:blank'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 2500));
const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9407/json/list')).json();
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
await new Promise(r=>setTimeout(r,3000));
await ev(`(() => { const app=document.getElementById('app'); document.documentElement.style.setProperty('--z','1'); app.style.width='390px'; app.style.maxWidth='390px'; app.style.height='844px'; app.style.zoom='1'; return 'ok'; })()`);

const EX = (sel) => `(() => {
  const g = document.querySelector(${JSON.stringify(sel)});
  if (!g) return 'NONE';
  return JSON.stringify([...g.querySelectorAll('.gi')].map(e => {
    const svg = e.querySelector('svg');
    const cs = getComputedStyle(svg);
    const label = e.querySelector('span');
    const lcs = label ? getComputedStyle(label) : null;
    return {
      t: e.textContent.trim(),
      color: cs.color,
      bg: cs.backgroundColor,
      w: cs.width,
      paths: [...svg.querySelectorAll('path,rect,circle')].map(p => { const pc=getComputedStyle(p); return pc.fill + '|' + pc.stroke; }),
      labelColor: lcs ? lcs.color : null,
      labelSize: lcs ? lcs.fontSize : null,
    };
  }));
})()`;

for (const th of THEMES) {
  await ev(`(() => { document.getElementById('app').dataset.theme=${JSON.stringify(th)}; switchTab('me'); return 'ok'; })()`);
  await new Promise(r=>setTimeout(r,500));
  const me = await ev(EX('.mgrid'));
  await ev(`(() => { switchTab('market'); setM('A股'); return 'ok'; })()`);
  await new Promise(r=>setTimeout(r,500));
  const mk = await ev(EX('.grid'));
  console.log('===== THEME ' + th + ' =====');
  console.log('ME   :', me);
  console.log('MARKET:', mk);
}
ws.close(); proc.kill(); process.exit(0);
