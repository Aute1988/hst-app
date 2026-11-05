/**
 * 调试：测量原型 zoom 对 getBoundingClientRect 的影响。
 */
import { spawn } from 'node:child_process';

const PORT = 9385;
const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--hide-scrollbars',
    `--remote-debugging-port=${PORT}`,
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
const page = targets.find((t) => t.type === 'page');
const ws = new WS(page.webSocketDebuggerUrl);
let id = 0;
const pending = new Map();
function send(method, params = {}) {
  const msgId = ++id;
  ws.send(JSON.stringify({ id: msgId, method, params }));
  return new Promise((resolve) => pending.set(msgId, resolve));
}
ws.on('message', (raw) => {
  const m = JSON.parse(raw.toString());
  if (m.id && pending.has(m.id)) {
    pending.get(m.id)(m);
    pending.delete(m.id);
  }
});
await new Promise((r) => ws.on('open', r));
await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', {
  width: 390,
  height: 844,
  deviceScaleFactor: 2,
  mobile: true,
});
await send('Page.navigate', { url: 'file:///D:/Users/Administrator/Desktop/hst/index.html' });
await new Promise((r) => setTimeout(r, 2200));

const res = await send('Runtime.evaluate', {
  expression: `(() => {
  try { localStorage.setItem('hst_logged','1'); S.logged=true; S.opened=true; } catch(e){}
  F['新股IPO']();
  const app = document.getElementById('app');
  const cs = getComputedStyle(app);
  const fbody = document.querySelector('#app .sub:last-of-type .fbody') ||
               document.querySelectorAll('#app .sub')[0].querySelector('.fbody');
  const hero = fbody.querySelector('.fhero');
  const small = hero.querySelector('small');
  const b = hero.querySelector('b');
  const r = (e) => { const x = e.getBoundingClientRect(); return {x:+x.x.toFixed(1),y:+x.y.toFixed(1),w:+x.width.toFixed(1),h:+x.height.toFixed(1)}; };
  return JSON.stringify({
    innerWidth: window.innerWidth,
    appZoom: cs.zoom,
    appRect: r(app),
    appOffsetWidth: app.offsetWidth,
    appClientWidth: app.clientWidth,
    fbodyRect: r(fbody),
    heroRect: r(hero),
    heroOffsetW: hero.offsetWidth,
    smallRect: r(small),
    smallFS: getComputedStyle(small).fontSize,
    bRect: r(b),
    bFS: getComputedStyle(b).fontSize,
    heroCS: (()=>{const c=getComputedStyle(hero);return {pad:c.padding,mar:c.margin,border:c.borderWidth};})(),
  }, null, 1);
})()`,
  returnByValue: true,
});
console.log(res.result?.result?.value);
ws.close();
proc.kill();
process.exit(0);
