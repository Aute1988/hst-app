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
const r = await launch(9615);
await r.send('Page.navigate', { url: `${RN_URL}/` });
await new Promise(res=>setTimeout(res,22000));
await r.ev(`(() => { const el=document.getElementById('root'); if(el){el.style.width='390px';el.style.maxWidth='390px';}return 'ok'; })()`);

// 切到动态 tab
await r.ev(`(() => {
  const t=[...document.querySelectorAll('[role=tab]')].find(x=>(x.innerText||'').trim()==='动态');
  if(t) t.click(); return !!t;
})()`);
await new Promise(res=>setTimeout(res,2000));
out.news = await r.ev(`(() => {
  const root=document.querySelector('[data-testid="route-Tabs"]');
  const t=root.innerText||'';
  const hasHeadline=t.includes('市场头条');
  // 找到「市场头条」文本节点的祖先，检查其所在容器链是否有 border/radius
  const els=[...root.querySelectorAll('*')].filter(e=>(e.textContent||'').trim()==='市场头条');
  let node=els.sort((a,b)=>a.children.length-b.children.length)[0];
  const chain=[];
  for(let i=0;i<6 && node;i++){
    const cs=getComputedStyle(node);
    chain.push({ tag:node.tagName, border:cs.borderTopWidth+' '+cs.borderTopStyle, radius:cs.borderRadius, shadow:cs.boxShadow.slice(0,30), margin:cs.marginLeft+'/'+cs.marginRight });
    node=node.parentElement;
  }
  return { hasHeadline, chain };
})()`);
await r.shot(path.join(ROOT,'scripts','_shot-news.png'));

// 进入新闻详情
await r.ev(`(() => {
  const root=document.querySelector('[data-testid="route-Tabs"]');
  const els=[...root.querySelectorAll('*')].filter(e=>/腾讯|美团|阿里|小米/.test((e.textContent||'').trim()) && e.children.length<=3);
  if(els[0]) els[0].click();
  return els.length;
})()`);
await new Promise(res=>setTimeout(res,2500));
out.article = await r.ev(`(() => {
  const root=document.querySelector('[data-testid="route-Article"]');
  if(!root) return 'NO-ARTICLE';
  const t=root.innerText||'';
  const els=[...root.querySelectorAll('*')].filter(e=>/^(HK|SH|SZ|US)$/.test((e.textContent||'').trim()));
  const tag=els[0];
  const cs=tag?getComputedStyle(tag):null;
  return { text:t.slice(0,300), tagText:tag?(tag.textContent||'').trim():null, tagBg:cs?cs.backgroundColor:null, tagColor:cs?cs.color:null, tagRadius:cs?cs.borderRadius:null };
})()`);
await r.shot(path.join(ROOT,'scripts','_shot-article.png'));
console.log(JSON.stringify(out,null,1));
r.proc.kill();
process.exit(0);
