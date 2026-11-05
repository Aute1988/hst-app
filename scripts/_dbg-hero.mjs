/**
 * 调试：测量原型某元素的行盒 / 匿名块结构。
 */
import { spawn } from 'node:child_process';

const FN = process.argv[2] ?? '新股IPO';
const SEL = process.argv[3] ?? '.fhero';
const PORT = 9393;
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
  document.documentElement.style.setProperty('--z','1');
  try { localStorage.setItem('hst_logged','1'); localStorage.setItem('hst_opened','1'); S.logged=true; S.opened=true; } catch(e){}
  F[${JSON.stringify(FN)}]();
  const s=document.querySelectorAll('#app .sub');
  const root = s[s.length-1].querySelector('.fbody');
  const el = root.querySelector(${JSON.stringify(SEL)});
  if (!el) return 'not found';
  const rr = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  const out = {
    tag: el.tagName,
    rect: { y: +rr.y.toFixed(1), h: +rr.height.toFixed(1) },
    fontSize: cs.fontSize,
    lineHeight: cs.lineHeight,
    padding: cs.padding,
    margin: cs.margin,
    display: cs.display,
    children: [...el.childNodes].map((n) => {
      if (n.nodeType === 3) {
        return { type: 'text', text: n.textContent.slice(0, 20) };
      }
      const r = n.getBoundingClientRect();
      const c = getComputedStyle(n);
      return {
        type: 'el',
        tag: n.tagName,
        cls: n.className,
        display: c.display,
        fs: c.fontSize,
        lh: c.lineHeight,
        mt: c.marginTop,
        mb: c.marginBottom,
        y: +(r.y - rr.y).toFixed(1),
        h: +r.height.toFixed(1),
        text: n.textContent.slice(0, 20),
      };
    }),
  };
  return JSON.stringify(out, null, 1);
})()`,
  returnByValue: true,
});
console.log(res.result?.result?.value);
ws.close();
proc.kill();
process.exit(0);
