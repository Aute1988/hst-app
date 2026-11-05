/** 市场页三 tab 切换验证：对比 RN 与原型的区块文本顺序 */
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

/* 取每个 .blk 的标题（sec-h b）文本 */
const BLOCK_TITLES = `(() => {
  const root = document.querySelector('[data-testid="route-Tabs"]') || document.body;
  const out=[];
  for (const e of root.querySelectorAll('div')) {
    const cs=getComputedStyle(e);
    if (parseFloat(cs.borderRadius)!==16) continue;
    const r=e.getBoundingClientRect();
    if (r.width<300) continue;
    // 找 sec-h 标题
    let t='';
    for (const c of e.children) {
      const t2=(c.textContent||'').trim().split('\\n')[0];
      if (t2 && t2.length<12) { t=t2; break; }
    }
    out.push(t || '(card)');
  }
  return out;
})()`;

const out = {};
/* 原型 */
{
  const p = await launch(9560);
  await p.send('Page.navigate', { url: `file:///${ROOT.replace(/\\/g,'/')}/20261102.html` });
  await new Promise(r=>setTimeout(r,3200));
  await p.ev(`(() => { const app=document.getElementById('app'); document.documentElement.style.setProperty('--z','1'); app.style.width='390px'; app.style.maxWidth='390px'; app.style.height='844px'; switchTab('market'); return 'ok'; })()`);
  for (const th of ['A股','港股','美股']) {
    await p.ev(`(() => { setM(${JSON.stringify(th)}); return 'ok'; })()`);
    await new Promise(r=>setTimeout(r,600));
    out['proto-'+th] = await p.ev(BLOCK_TITLES);
  }
  p.ws.close(); p.proc.kill();
}
/* RN */
{
  const r = await launch(9561);
  await r.send('Page.navigate', { url: `${RN_URL}/` });
  await new Promise(res=>setTimeout(res,5000));
  await r.send('Page.navigate', { url: `${RN_URL}/?route=Tabs` });
  await new Promise(res=>setTimeout(res,14000));
  await r.ev(`(() => { try{ const el=document.getElementById('root'); if(el){el.style.width='390px';el.style.maxWidth='390px';} }catch(e){} return 'ok'; })()`);
  for (const th of ['A股','港股','美股']) {
    await r.ev(`(() => { const tabs=[...document.querySelectorAll('[role=tab]')]; const t=tabs.find(x=>x.getAttribute('aria-label')===${JSON.stringify(th)}); if(t)t.click(); return 'ok'; })()`);
    await new Promise(res=>setTimeout(res,1800));
    out['rn-'+th] = await r.ev(BLOCK_TITLES);
  }
  r.ws.close(); r.proc.kill();
}
console.log(JSON.stringify(out, null, 1));
process.exit(0);
