import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const RN_URL = 'http://localhost:8082';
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
    const res = await send('Runtime.evaluate', { expression:e, returnByValue:true, awaitPromise:true });
    if (res.result?.exceptionDetails) return { __err: res.result.exceptionDetails.exception?.description };
    return res.result?.result?.value;
  };
  const shot = async (file) => { const r2 = await send('Page.captureScreenshot', { format:'png' }); fs.writeFileSync(file, Buffer.from(r2.result.data, 'base64')); };
  return { proc, ws, send, ev, shot };
}
const out = {};
const r = await launch(9617);
await r.send('Page.navigate', { url: `${RN_URL}/?route=Article&title=x` });
await new Promise(res=>setTimeout(res,22000));
await r.ev(`(() => { const el=document.getElementById('root'); if(el){el.style.width='390px';el.style.maxWidth='390px';}return 'ok'; })()`);
out.article = await r.ev(`(() => {
  const root=document.querySelector('[data-testid="route-Article"]');
  if(!root) return 'NO-ARTICLE';
  const els=[...root.querySelectorAll('*')].filter(e=>/^(HK|SH|SZ|US)$/.test((e.textContent||'').trim()));
  const tag=els[0];
  const cs=tag?getComputedStyle(tag):null;
  const row=tag?tag.parentElement:null;
  return { tagText:tag?(tag.textContent||'').trim():null, tagBg:cs?cs.backgroundColor:null, tagColor:cs?cs.color:null, tagRadius:cs?cs.borderRadius:null, tagSize:cs?cs.fontSize:null, rowText:row?(row.innerText||'').trim():null };
})()`);
await r.shot(path.join(ROOT,'scripts','_shot-article.png'));

// 详情页：五档间距 + 指数成分股
await r.send('Page.navigate', { url: `${RN_URL}/?route=Detail&code=00700` });
await new Promise(res=>setTimeout(res,9000));
out.detail = await r.ev(`(() => {
  const root=document.querySelector('[data-testid="route-Detail"]');
  if(!root) return 'NO';
  const t=root.innerText||'';
  const els=[...root.querySelectorAll('*')].filter(e=>(e.textContent||'').trim()==='买1');
  let node=els[0];
  const info={};
  for(let i=0;i<8 && node;i++){
    const cs=getComputedStyle(node);
    if(cs.display==='flex' && cs.flexDirection==='row'){ info.gap=cs.gap||cs.columnGap; info.flexDirection=cs.flexDirection; break; }
    node=node.parentElement;
  }
  return { hasOb: t.includes('买1')&&t.includes('卖1'), ob: info, hasCons: t.includes('成分股') };
})()`);
await r.shot(path.join(ROOT,'scripts','_shot-detail.png'));

// 指数详情
await r.send('Page.navigate', { url: `${RN_URL}/?route=Detail&code=HSI` });
await new Promise(res=>setTimeout(res,9000));
out.idxDetail = await r.ev(`(() => {
  const root=document.querySelector('[data-testid="route-Detail"]');
  if(!root) return 'NO';
  const t=root.innerText||'';
  return { hasCons: t.includes('成分股'), hasOb: t.includes('买1') };
})()`);
await r.shot(path.join(ROOT,'scripts','_shot-idx.png'));
console.log(JSON.stringify(out,null,1));
r.proc.kill();
process.exit(0);
