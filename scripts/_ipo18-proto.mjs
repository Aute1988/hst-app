// 原型 新股IPO 页面 + 申购弹窗 的 computed style 采样
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9481;

const proc = spawn(CHROME, ['--headless=new','--disable-gpu','--no-sandbox','--hide-scrollbars',`--remote-debugging-port=${PORT}`,'--window-size=390,844','about:blank'], { stdio: 'ignore' });
await new Promise(r=>setTimeout(r,2500));
const { default: WS } = await import('ws');
const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
const page = targets.find(t=>t.type==='page');
const ws = new WS(page.webSocketDebuggerUrl);
let id=0; const pending=new Map();
const send=(m,p={})=>{const i=++id; ws.send(JSON.stringify({id:i,method:m,params:p})); return new Promise(r=>pending.set(i,r));};
ws.on('message',(raw)=>{const m=JSON.parse(raw.toString()); if(m.id&&pending.has(m.id)){pending.get(m.id)(m); pending.delete(m.id);}});
await new Promise(r=>ws.on('open',r));
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:2,mobile:true});
const ev=async(e)=>{const res=await send('Runtime.evaluate',{expression:e,returnByValue:true}); if(res.result?.exceptionDetails) return {__err:res.result.exceptionDetails.exception?.description}; return res.result?.result?.value;};
const shot=async(f)=>{const r=await send('Page.captureScreenshot',{format:'png'}); fs.writeFileSync(f,Buffer.from(r.result.data,'base64'));};

const THEME = process.argv[2] || 'white';
const MODE = process.argv[3] || 'sub';   // sub | mine
const OUT = process.argv[4] || `.tmp-proto-ipo-${THEME}-${MODE}.png`;

await send('Page.navigate',{url:'http://localhost:9455/20261102.html'});
await new Promise(r=>setTimeout(r,3000));
await ev(`(()=>{ const app=document.getElementById('app'); app.dataset.theme=${JSON.stringify(THEME)}; return 'ok'; })()`);
await ev(`(()=>{ openFeat('新股IPO'); return 'ok'; })()`);
await new Promise(r=>setTimeout(r,1200));

// 采样：hero / ipo-sw / seg / 卡片
const info = await ev(`(() => {
  const q=(s)=>document.querySelector(s);
  const box=(e)=>{ if(!e) return null; const r=e.getBoundingClientRect(); const cs=getComputedStyle(e); return {
    rect:[+r.x.toFixed(1),+r.y.toFixed(1),+r.width.toFixed(1),+r.height.toFixed(1)],
    text:(e.innerText||'').trim().slice(0,80),
    color:cs.color, bg:cs.backgroundColor, bgImage:cs.backgroundImage.slice(0,120),
    fs:cs.fontSize, fw:cs.fontWeight, radius:cs.borderRadius, shadow:cs.boxShadow.slice(0,140),
    padding:cs.padding, margin:cs.margin, border:cs.borderWidth+' '+cs.borderColor };
  };
  return {
    title: box(q('#ipoTitle')),
    hero: box(q('.fhero')),
    ipoHt: box(q('.ipo-ht')),
    sw: box(q('#ipoSw')),
    swItems: [...document.querySelectorAll('#ipoSw span')].map(box),
    stat: box(q('#ipoStat')),
    seg: box(q('#ipoSeg')),
    segItems: [...document.querySelectorAll('#ipoSeg span')].map(box),
    body: box(q('#ipoBody')),
    card: box(q('#ipoBody .fcard')),
    ih: box(q('#ipoBody .ih')),
    kv4: box(q('#ipoBody .kv4')),
    fbtn: box(q('#ipoBody .fbtn')),
    empty: box(q('#ipoBody .empty')),
    note: box(q('#ipoNote')),
  };
})()`);
console.log(JSON.stringify(info,null,1));

if (MODE === 'mine') {
  await ev(`(()=>{ ipoMode('我的'); return 'ok'; })()`);
  await new Promise(r=>setTimeout(r,800));
}
if (MODE === 'sub') {
  // 打开认购弹窗
  await ev(`(()=>{ const b=document.querySelector('#ipoBody .fbtn'); if(b) b.click(); return 'ok'; })()`);
  await new Promise(r=>setTimeout(r,900));
}
const sheet = await ev(`(() => {
  const q=(s)=>document.querySelector(s);
  const box=(e)=>{ if(!e) return null; const r=e.getBoundingClientRect(); const cs=getComputedStyle(e); return {
    rect:[+r.x.toFixed(1),+r.y.toFixed(1),+r.width.toFixed(1),+r.height.toFixed(1)],
    text:(e.innerText||'').trim().slice(0,80),
    color:cs.color, bg:cs.backgroundColor, bgImage:cs.backgroundImage.slice(0,160),
    fs:cs.fontSize, fw:cs.fontWeight, radius:cs.borderRadius, shadow:cs.boxShadow.slice(0,160),
    padding:cs.padding, margin:cs.margin, border:cs.borderWidth+' '+cs.borderColor };
  };
  return {
    sheet: box(q('.sheet')),
    h3: box(q('.sheet h3')),
    sub2: box(q('.sheet .sub2')),
    kv4: box(q('.sheet .kv4')),
    fq: box(q('.sheet .fq')),
    opts: box(q('.sheet .opts')),
    chip: box(q('.sheet .chip')),
    pbtn: box(q('.sheet .pbtn')),
    pbtnText: box(q('.sheet .pbtn') ? [...q('.sheet .pbtn').childNodes].length ? null : null : null),
  };
})()`);
console.log('SHEET', JSON.stringify(sheet,null,1));
await shot(OUT);
console.log('saved', OUT);
ws.close(); proc.kill(); process.exit(0);
