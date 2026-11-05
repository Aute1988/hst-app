// RN Ipo 页 DOM + computed style 探针
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9483;
const THEME = process.argv[2] || 'white';
const OUTFILE = process.argv[3] || '.tmp-p18-rn.json';
const parts = [];
const say = (...a) => parts.push(a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x, null, 1))).join(' '));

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
const ev=async(e)=>{const res=await send('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true}); if(res.result?.exceptionDetails) return {__err:res.result.exceptionDetails.exception?.description}; return res.result?.result?.value;};
const shot=async(f)=>{const r=await send('Page.captureScreenshot',{format:'png'}); fs.writeFileSync(f,Buffer.from(r.result.data,'base64'));};

await send('Page.addScriptToEvaluateOnNewDocument',{source:`
try{localStorage.setItem('hst.theme', JSON.stringify({name:${JSON.stringify(THEME)},riseFall:'redUp',fontSizeLevel:'normal'}));
localStorage.setItem('hst.app', JSON.stringify({state:{user:{logged:true,phone:'13800138000',email:'a@b.com',org:'8888',nickname:'8888'},account:{opened:true,openStep:4},watchlist:[],orders:[],messages:[],readMsgs:[],channelOrder:{}},version:0}));}catch(e){}
`});
await send('Page.navigate',{url:'http://localhost:8082/?route=Ipo'});
await new Promise(r=>setTimeout(r,9000));

const dump = async (label) => {
  const o = await ev(`(() => {
    const all=[...document.querySelectorAll('*')];
    const byText=(t)=>all.find(e=>e.children.length===0 && (e.textContent||'').trim()===t);
    const box=(e)=>{ if(!e) return null; const r=e.getBoundingClientRect(); const cs=getComputedStyle(e); return {
      rect:[+r.x.toFixed(1),+r.y.toFixed(1),+r.width.toFixed(1),+r.height.toFixed(1)],
      text:(e.textContent||'').trim().slice(0,100),
      color:cs.color, bg:cs.backgroundColor, bgImage:cs.backgroundImage.slice(0,170),
      fs:cs.fontSize, fw:cs.fontWeight, ls:cs.letterSpacing, radius:cs.borderRadius,
      shadow:cs.boxShadow.slice(0,200), padding:cs.padding, margin:cs.margin, border:cs.borderWidth+' '+cs.borderColor };
    };
    const sw=[...document.querySelectorAll('div')].filter(e=>/^申购\\s*我的$/.test((e.textContent||'').trim()) && e.children.length===2);
    const hero=document.querySelector('[data-testid]');
    return {
      bodyText: document.body.innerText.slice(0,900),
      ipoSwCandidates: sw.map(box),
      title: box(byText('A股 · 港股 新股一站申购') || byText('我的新股') || byText('港美新股一站认购')),
      heroSmall: box(byText('新股中心')),
      stat: box([...document.querySelectorAll('*')].find(e=>e.children.length===3 && /可认购|可申购/.test(e.textContent||''))),
    };
  })()`);
  say('=== '+label+' ===');
  say(JSON.stringify(o,null,1));
};
await dump('初始');
await shot(`.tmp-p18-rn-${THEME}-sub.png`);
fs.writeFileSync(OUTFILE, parts.join('\n'), 'utf8');
console.log('saved '+OUTFILE);
ws.close(); proc.kill(); process.exit(0);
