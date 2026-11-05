import { spawn } from 'node:child_process';
const PORT = 9395;
const chrome = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const proc = spawn(chrome, ['--headless=new','--disable-gpu','--no-sandbox','--hide-scrollbars',`--remote-debugging-port=${PORT}`,'--window-size=390,844','about:blank'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 2500));
const { default: WS } = await import('ws');
const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
const ws = new WS(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
let id = 0; const pending = new Map();
const send = (m, p = {}) => { const i = ++id; ws.send(JSON.stringify({ id: i, method: m, params: p })); return new Promise((r) => pending.set(i, r)); };
ws.on('message', (raw) => { const m = JSON.parse(raw.toString()); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
await new Promise((r) => ws.on('open', r));
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: "try{localStorage.setItem('hst.theme',JSON.stringify({name:'dark',riseFall:'redUp',fontSizeLevel:'normal'}))}catch(e){}" });
await send('Page.navigate', { url: 'http://localhost:8082/?route=News' });
await new Promise((r) => setTimeout(r, 11000));
const res = await send('Runtime.evaluate', {
  expression: `(() => {
  const all = [...document.querySelectorAll('*')];
  const out = [];
  const hits = all.filter((e) => (e.textContent||'').includes('特朗普媒体科技集团'));
  hits.slice(0,6).forEach((e) => {
    const cs = getComputedStyle(e);
    out.push(e.tagName + ' cls=' + (e.className||'').toString().slice(0,40) + ' | color=' + cs.color + ' | bg=' + cs.backgroundColor + ' | txt=' + (e.textContent||'').trim().slice(0,40));
  });
  out.push('---- count=' + hits.length);
  return out.join('\\n');
})()`,
  returnByValue: true,
});
console.log(res.result?.result?.value);
proc.kill(); process.exit(0);
