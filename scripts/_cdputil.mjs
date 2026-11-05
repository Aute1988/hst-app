/**
 * 通用 CDP 工具 —— 可靠点击（取可见面积最大的叶子节点）
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

export async function launch(port) {
  const proc = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
    `--remote-debugging-port=${port}`, '--window-size=390,844', 'about:blank'], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 2500));
  const { default: WS } = await import('ws');
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page = targets.find((t) => t.type === 'page');
  const ws = new WS(page.webSocketDebuggerUrl);
  let id = 0; const pending = new Map();
  const send = (m, p = {}) => { const i = ++id; ws.send(JSON.stringify({ id: i, method: m, params: p })); return new Promise((r) => pending.set(i, r)); };
  ws.on('message', (raw) => { const m = JSON.parse(raw.toString()); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
  await new Promise((r) => ws.on('open', r));
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  const ev = async (e) => {
    const res = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true });
    if (res.result?.exceptionDetails) return { __err: res.result.exceptionDetails.exception?.description };
    return res.result?.result?.value;
  };
  const shot = async (file) => {
    const r2 = await send('Page.captureScreenshot', { format: 'png' });
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, Buffer.from(r2.result.data, 'base64'));
  };
  const click = async (x, y) => {
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await new Promise((r) => setTimeout(r, 70));
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  };
  return { proc, ws, send, ev, shot, click };
}

/** 找可见面积最大的、文本匹配的叶子节点，返回视口坐标 */
export const locate = (b, txt, opts = {}) => b.ev(`(() => {
  const re = ${opts.regex ? `new RegExp(${JSON.stringify(txt)})` : `null`};
  const exact = ${opts.exact === false ? 'false' : 'true'};
  const els=[...document.querySelectorAll('*')].filter(e=>{
    if(e.children.length>0) return false;
    const t=(e.innerText||e.textContent||'').trim();
    if(!t) return false;
    return re ? re.test(t) : (exact ? t===${JSON.stringify(txt)} : t.includes(${JSON.stringify(txt)}));
  });
  let best=null, bestArea=0;
  for(const e of els){
    const r=e.getBoundingClientRect();
    const cs=getComputedStyle(e);
    if(cs.display==='none'||cs.visibility==='hidden'||Number(cs.opacity)===0) continue;
    const area=r.width*r.height;
    if(area>bestArea && r.width>2 && r.height>2){ bestArea=area; best=e; }
  }
  if(!best) return null;
  best.scrollIntoView({block:'center'});
  const r=best.getBoundingClientRect();
  return {x:r.left+r.width/2, y:r.top+r.height/2, w:r.width, h:r.height, text:(best.innerText||'').trim().slice(0,40)};
})()`);

export const clickAt = async (b, p, wait = 1200) => {
  if (!p) return false;
  await b.click(p.x, p.y);
  await new Promise((r) => setTimeout(r, wait));
  return true;
};
