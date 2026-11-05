// 原型 新股IPO：申购模式 / 我的模式 / 申购弹窗 的完整 DOM + computed style
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const OUTFILE = process.argv[5] || '.tmp-p18-proto.json';
const sink = { parts: [] };
const say = (...a) => sink.parts.push(a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x, null, 1))).join(' '));

const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9482;
const THEME = process.argv[2] || 'white';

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

// 注入登录态
await send('Page.addScriptToEvaluateOnNewDocument',{source:`
  try{localStorage.setItem('hst_logged','1');localStorage.setItem('hst_opened','1');
  localStorage.setItem('hst_fs',JSON.stringify({ipo:[{c:'02718',lots:2,way:'现金申购'},{c:'732618',lots:1,way:'现金申购',res:'中签 1 手 🎉'}]}));}catch(e){}
`});
await send('Page.navigate',{url:'http://localhost:9455/20261102.html'});
await new Promise(r=>setTimeout(r,3000));
await ev(`(()=>{ document.getElementById('app').dataset.theme=${JSON.stringify(THEME)}; return 'ok'; })()`);
await ev(`(()=>{ openFeat('新股IPO'); return 'ok'; })()`);
await new Promise(r=>setTimeout(r,1000));

const dump = async (label) => {
  const o = await ev(`(() => {
    const box=(e)=>{ if(!e) return null; const r=e.getBoundingClientRect(); const cs=getComputedStyle(e); return {
      rect:[+r.x.toFixed(1),+r.y.toFixed(1),+r.width.toFixed(1),+r.height.toFixed(1)],
      text:(e.innerText||'').trim().slice(0,120),
      color:cs.color, bg:cs.backgroundColor, bgImage:cs.backgroundImage.slice(0,170),
      fs:cs.fontSize, fw:cs.fontWeight, ls:cs.letterSpacing, radius:cs.borderRadius,
      shadow:cs.boxShadow.slice(0,200), padding:cs.padding, margin:cs.margin,
      border:cs.borderWidth+' '+cs.borderColor, display:cs.display, gap:cs.gap, cols:cs.gridTemplateColumns };
    };
    const sub=document.querySelector('.sub');
    return {
      nav: box(sub && sub.querySelector('.nav')),
      title: box(document.getElementById('ipoTitle')),
      hero: box(document.querySelector('.fhero')),
      heroSmall: box(document.querySelector('.ipo-ht > small')),
      ipoHt: box(document.querySelector('.ipo-ht')),
      sw: box(document.getElementById('ipoSw')),
      swItems: [...document.querySelectorAll('#ipoSw span')].map(box),
      stat: box(document.getElementById('ipoStat')),
      statItems: [...(document.querySelectorAll('#ipoStat > div')||[])].map(box),
      seg: box(document.getElementById('ipoSeg')),
      segItems: [...document.querySelectorAll('#ipoSeg span')].map(box),
      note: box(document.getElementById('ipoNote')),
      body: box(document.getElementById('ipoBody')),
      card: box(document.querySelector('#ipoBody .fcard')),
      ih: box(document.querySelector('#ipoBody .ih')),
      ihName: box(document.querySelector('#ipoBody .ih b')),
      ihMk: box(document.querySelector('#ipoBody .ih .mk')),
      ihCode: box(document.querySelector('#ipoBody .ih small')),
      ihEm: box(document.querySelector('#ipoBody .ih em')),
      kv4: box(document.querySelector('#ipoBody .kv4')),
      kv4Items: [...document.querySelectorAll('#ipoBody .kv4 > div')].map(box),
      kvr: box(document.querySelector('#ipoBody .kvr')),
      kvrB: box(document.querySelector('#ipoBody .kvr b')),
      kvrSpan: box(document.querySelector('#ipoBody .kvr span')),
      fbtn: box(document.querySelector('#ipoBody .fbtn')),
      ipoOps: box(document.querySelector('#ipoBody .ipo-ops')),
      empty: box(document.querySelector('#ipoBody .empty')),
      bodyHTML: document.getElementById('ipoBody') ? document.getElementById('ipoBody').innerHTML.slice(0,1600) : null,
    };
  })()`);
  say('=== ' + label + ' ===');
  say(JSON.stringify(o, null, 1));
};

await dump('申购模式');
await shot(`.tmp-p18-proto-${THEME}-sub.png`);

// 打开申购弹窗
await ev(`(()=>{ const b=document.querySelector('#ipoBody .fbtn'); if(b) b.click(); return 'ok'; })()`);
await new Promise(r=>setTimeout(r,900));
const sheet = await ev(`(() => {
  const box=(e)=>{ if(!e) return null; const r=e.getBoundingClientRect(); const cs=getComputedStyle(e); return {
    rect:[+r.x.toFixed(1),+r.y.toFixed(1),+r.width.toFixed(1),+r.height.toFixed(1)],
    text:(e.innerText||'').trim().slice(0,120),
    color:cs.color, bg:cs.backgroundColor, bgImage:cs.backgroundImage.slice(0,180),
    fs:cs.fontSize, fw:cs.fontWeight, radius:cs.borderRadius,
    shadow:cs.boxShadow.slice(0,220), padding:cs.padding, margin:cs.margin, border:cs.borderWidth+' '+cs.borderColor };
  };
  const s=document.querySelector('.sheet');
  return {
    sheet: box(s), h3: box(s&&s.querySelector('h3')), sub2: box(s&&s.querySelector('.sub2')),
    kv4: box(s&&s.querySelector('.kv4')), ipoSk: box(s&&s.querySelector('.ipo-sk')),
    fq: box(s&&s.querySelector('.fq')), fqSpan: box(s&&s.querySelector('.fq > span')),
    opts: box(s&&s.querySelector('.opts')), chip: box(s&&s.querySelector('.chip')),
    chipOn: box(s&&s.querySelector('.chip.on')),
    pbtn: box(s&&s.querySelector('.pbtn')),
    sheetHTML: s? s.innerHTML.slice(0,1400):null,
  };
})()`);
say('=== SHEET ===');
say(JSON.stringify(sheet, null, 1));
await shot(`.tmp-p18-proto-${THEME}-sheet.png`);

// 我的模式
await ev(`(()=>{ closeSheet(); ipoMode('我的'); return 'ok'; })()`);
await new Promise(r=>setTimeout(r,900));
await dump('我的模式');
await shot(`.tmp-p18-proto-${THEME}-mine.png`);

fs.writeFileSync(OUTFILE, sink.parts.join('\n'), 'utf8');
console.log('saved ' + OUTFILE);
ws.close(); proc.kill(); process.exit(0);
