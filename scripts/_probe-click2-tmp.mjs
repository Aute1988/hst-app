import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const URL_ = process.argv[2];
const OUT = process.argv[3];
const REMOVE_GLOBAL = process.env.REMOVE_GLOBAL === '1';

const proc = spawn(CHROME, ['--headless=new','--disable-gpu','--no-sandbox','--hide-scrollbars','--remote-debugging-port=9413','--window-size=390,844','about:blank'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 2500));
const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9413/json/list')).json();
const page = targets.find((t) => t.type === 'page');
const ws = new WS(page.webSocketDebuggerUrl);
let id = 0; const pending = new Map();
const send = (method, params = {}) => { const i = ++id; ws.send(JSON.stringify({id:i,method,params})); return new Promise(r=>pending.set(i,r)); };
ws.on('message', (raw) => { const m = JSON.parse(raw.toString()); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
await new Promise((r) => ws.on('open', r));
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width:390, height:844, deviceScaleFactor:2, mobile:true });
await send('Page.navigate', { url: URL_ });
await new Promise(r=>setTimeout(r, 7000));
const ev = async (e) => (await send('Runtime.evaluate', { expression:e, returnByValue:true, awaitPromise:true })).result?.result?.value;
const mouse = async (type, x, y) => {
  await send('Input.dispatchMouseEvent', { type, x, y, button:'left', clickCount: type==='mousePressed'?1:0, buttons: type==='mouseReleased'?0:1 });
};
if (REMOVE_GLOBAL) {
  await ev(`(()=>{const s=document.querySelector('style[data-hst-outline]');if(s)s.remove();const t=document.querySelector('style[data-hst-settings-focus]');if(t)t.remove();return 'removed';})()`);
}
const clickAt = async (expr) => {
  const pos = await ev(expr);
  if (!pos) return false;
  const {x,y} = JSON.parse(pos);
  await mouse('mousePressed', x, y); await new Promise(r=>setTimeout(r,60)); await mouse('mouseReleased', x, y);
  await new Promise(r=>setTimeout(r, 1000));
  return true;
};
const nickExpr = `(()=>{const t=[...document.querySelectorAll('div,span')].find(e=>(e.textContent||'').trim()==='昵称'&&e.children.length===0);if(!t)return null;const r=t.getBoundingClientRect();return JSON.stringify({x:r.x+r.width/2,y:r.y+r.height/2});})()`;
console.log('click nick:', await clickAt(nickExpr));
console.log('dialog present:', await ev(`!!document.querySelector('[role=dialog]')`));
const inputExpr = `(()=>{const i=document.querySelector('input');if(!i)return null;const r=i.getBoundingClientRect();return JSON.stringify({x:r.x+r.width/2,y:r.y+r.height/2});})()`;
console.log('click input:', await clickAt(inputExpr));
console.log(await ev(`(()=>{const i=document.querySelector('input');if(!i)return 'NO_INPUT';const c=getComputedStyle(i);return 'outline='+c.outline+' style='+c.outlineStyle+' w='+c.outlineWidth+' color='+c.outlineColor+' bg='+c.backgroundColor+' shadow='+c.boxShadow+' fv='+i.matches(':focus-visible')+' hasGlobal='+!!document.querySelector('style[data-hst-outline]')+' hasLocal='+!!document.querySelector('style[data-hst-settings-focus]');})()`));
const shot = await send('Page.captureScreenshot', { format:'png' });
fs.writeFileSync(OUT, Buffer.from(shot.result.data,'base64'));
console.log('saved', OUT);
ws.close(); proc.kill(); process.exit(0);
