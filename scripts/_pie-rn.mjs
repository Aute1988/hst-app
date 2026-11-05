// 检查 RN 个股详情页饼图的 computed style 与像素
import { spawn } from 'node:child_process';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9419;
const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--remote-debugging-port=' + PORT,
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
await send('Page.addScriptToEvaluateOnNewDocument', {
  source:
    "try{localStorage.setItem('hst.theme',JSON.stringify({name:'dark',riseFall:'redUp',fontSizeLevel:'normal'}))}catch(e){}",
});
await send('Page.navigate', { url: 'http://localhost:8082/?route=Detail&code=00700' });
await new Promise((r) => setTimeout(r, 12000));

const expr = `
(() => {
  // 找到「主力净流入」文字，其父级就是内圈
  const all = [...document.querySelectorAll('div,span')];
  const label = all.find((e) => e.children.length === 0 && e.textContent.trim() === '主力净流入');
  if (!label) return 'NO-LABEL';
  const inner = label.parentElement;
  const pie = inner.parentElement;
  const is = getComputedStyle(inner);
  const ps = getComputedStyle(pie);
  const r = pie.getBoundingClientRect();
  const ir = inner.getBoundingClientRect();
  const svg = pie.querySelector('svg');
  const circles = [...(svg ? svg.querySelectorAll('circle') : [])].map((c) => ({
    r: c.getAttribute('r'),
    sw: c.getAttribute('stroke-width'),
    dash: (c.getAttribute('stroke-dasharray') || '').slice(0, 40),
    off: c.getAttribute('stroke-dashoffset'),
    stroke: c.getAttribute('stroke'),
  }));
  return JSON.stringify({
    pie: { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), br: ps.borderRadius },
    inner: { w: Math.round(ir.width), h: Math.round(ir.height), bg: is.backgroundColor, fs: is.fontSize, fw: is.fontWeight, color: is.color, text: inner.innerText },
    label: { fs: getComputedStyle(label).fontSize, color: getComputedStyle(label).color, fw: getComputedStyle(label).fontWeight },
    svgBox: svg ? (() => { const b = svg.getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height) }; })() : null,
    circles,
  });
})()
`;
const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
console.log('PIE:', r.result.result.value);
// 滚动到饼图
await send('Runtime.evaluate', {
  expression: `(()=>{
    const all=[...document.querySelectorAll('div,span')];
    const label=all.find(e=>e.children.length===0&&e.textContent.trim()==='主力净流入');
    if(label){ const b=label.getBoundingClientRect(); window.scrollTo(0, window.scrollY + b.top - 120); }
    return 'ok';
  })()`,
});
await new Promise((r) => setTimeout(r, 1200));
const fs = await import('node:fs');
const shot = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync('.tmp-pie-rn.png', Buffer.from(shot.result.data, 'base64'));
console.log('saved .tmp-pie-rn.png');
ws.close();
proc.kill();
process.exit(0);
