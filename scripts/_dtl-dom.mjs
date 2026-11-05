// 测量原型与 RN 个股详情页的区块顺序与几何
import { spawn } from 'node:child_process';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9422;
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

// ---------- 原型 ----------
await send('Page.navigate', { url: 'http://localhost:9455/20261102.html' });
await new Promise((r) => setTimeout(r, 4500));
await send('Runtime.evaluate', {
  expression: `document.getElementById('app').dataset.theme='dark'; openDetail('00700');`,
});
await new Promise((r) => setTimeout(r, 2500));
const pExpr = `
(() => {
  const scroll = document.querySelector('.sub .scroll') || document.querySelector('.scroll');
  if (!scroll) return 'NO-SCROLL';
  const blk = scroll.querySelector('.blk');
  const kids = [...(blk ? blk.children : [])].map((e) => {
    const b = e.getBoundingClientRect();
    const s = getComputedStyle(e);
    return {
      cls: e.className,
      w: Math.round(b.width),
      h: Math.round(b.height),
      y: Math.round(b.top),
      pt: s.paddingTop,
      pb: s.paddingBottom,
      mt: s.marginTop,
      mb: s.marginBottom,
      text: (e.innerText || '').replace(/\\n/g, '|').slice(0, 60),
    };
  });
  return JSON.stringify(kids);
})()
`;
const pr = await send('Runtime.evaluate', { expression: pExpr, returnByValue: true });
console.log('=== 原型 .scroll 子元素 ===');
try {
  console.log(JSON.parse(pr.result.result.value).map((o) => JSON.stringify(o)).join('\n'));
} catch {
  console.log(pr.result.result.value);
}

// ---------- RN ----------
await send('Page.navigate', { url: 'http://localhost:8082/?route=Detail&code=00700' });
await new Promise((r) => setTimeout(r, 11000));
const rExpr = `
(() => {
  const root = document.getElementById('root');
  // 找到包含「主力净流入」的最上层可滚动容器
  const all = [...root.querySelectorAll('div')];
  const label = all.find((e) => e.children.length === 0 && e.textContent.trim() === '主力净流入');
  if (!label) return 'NO-LABEL';
  // 向上找带 overflow 的滚动容器
  let sc = label;
  while (sc && sc !== root) {
    const s = getComputedStyle(sc);
    if (/(auto|scroll)/.test(s.overflowY) && sc.children.length) break;
    sc = sc.parentElement;
  }
  if (!sc || sc === root) sc = label.parentElement;
  const kids = [...sc.children].map((e) => {
    const b = e.getBoundingClientRect();
    const s = getComputedStyle(e);
    return {
      cls: (e.className || '').toString().slice(0, 30),
      w: Math.round(b.width),
      h: Math.round(b.height),
      x: Math.round(b.left),
      y: Math.round(b.top),
      bg: s.backgroundColor,
      text: (e.innerText || '').replace(/\\n/g, '|').slice(0, 70),
    };
  });
  // 递归抓两层
  const deep = [...sc.children].map((e) => {
    const flowBlk = [...e.querySelectorAll('*')].find(
      (n) => n.children.length && (n.innerText || '').indexOf('主力净流入') >= 0,
    );
    const flowKids = flowBlk
      ? [...flowBlk.children].map((k) => {
          const b = k.getBoundingClientRect();
          const s = getComputedStyle(k);
          return {
            h: Math.round(b.height),
            y: Math.round(b.top),
            pt: s.paddingTop,
            pb: s.paddingBottom,
            mt: s.marginTop,
            text: (k.innerText || '').replace(/\\n/g, '|').slice(0, 50),
          };
        })
      : [];
    return {
      cls: (e.className || '').toString().slice(0, 26),
      h: Math.round(e.getBoundingClientRect().height),
      text: (e.innerText || '').replace(/\\n/g, '|').slice(0, 60),
      flowBlkH: flowBlk ? Math.round(flowBlk.getBoundingClientRect().height) : null,
      flowKids,
      kids: [...e.children].map((k) => ({
        cls: (k.className || '').toString().slice(0, 26),
        h: Math.round(k.getBoundingClientRect().height),
        x: Math.round(k.getBoundingClientRect().left),
        w: Math.round(k.getBoundingClientRect().width),
        pt: getComputedStyle(k).paddingTop,
        pb: getComputedStyle(k).paddingBottom,
        text: (k.innerText || '').replace(/\\n/g, '|').slice(0, 50),
      })),
    };
  });
  return JSON.stringify({ scCls: (sc.className||'').toString().slice(0,40), kids, deep });
})()
`;
const rr = await send('Runtime.evaluate', { expression: rExpr, returnByValue: true });
console.log('\n=== RN 滚动容器子元素 ===');
try {
  const v = JSON.parse(rr.result.result.value);
  console.log('SCROLLER:', v.scCls);
  console.log(v.kids.map((o) => JSON.stringify(o)).join('\n'));
  console.log('--- DEEP ---');
  (v.deep || []).forEach((d) => {
    console.log(`[${d.cls}] h=${d.h} flowBlkH=${d.flowBlkH} :: ${d.text}`);
    (d.kids || []).forEach((k) =>
      console.log(`    - [${k.cls}] ${k.w}x${k.h} @x${k.x} pt${k.pt} pb${k.pb} :: ${k.text}`),
    );
    (d.flowKids || []).forEach((k) =>
      console.log(`    F [h=${k.h} y=${k.y} pt${k.pt} pb${k.pb} mt${k.mt}] :: ${k.text}`),
    );
  });
} catch {
  console.log(rr.result.result.value);
}

ws.close();
proc.kill();
process.exit(0);
