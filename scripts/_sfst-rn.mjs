// 测 RN 成交统计格子的高度构成
import { spawn } from 'node:child_process';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9424;
const proc = spawn(
  chrome,
  ['--headless=new','--disable-gpu','--no-sandbox','--remote-debugging-port=' + PORT,'--window-size=390,844','about:blank'],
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
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
});
await new Promise((r) => ws.on('open', r));
await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.addScriptToEvaluateOnNewDocument', {
  source: "try{localStorage.setItem('hst.theme',JSON.stringify({name:'dark',riseFall:'redUp',fontSizeLevel:'normal'}))}catch(e){}",
});
await send('Page.navigate', { url: 'http://localhost:8082/?route=Detail&code=00700' });
await new Promise((r) => setTimeout(r, 11000));

const expr = `
(() => {
  const all = [...document.querySelectorAll('div,span')];
  // 找「成交统计」标题，其后的兄弟区块就是 .sf-st
  const title = all.find((e) => e.children.length === 0 && e.textContent.trim() === '成交统计');
  if (!title) return 'NO-TITLE';
  let st = title.parentElement;         // .sec-h
  while (st) {
    const s = getComputedStyle(st);
    if (st.children.length && st.querySelector('*') && (st.innerText||'').includes('成交量')) break;
    st = st.parentElement;
  }
  if (!st) return 'NO-ST';
  const cells = [...st.querySelectorAll('*')].filter((e) => e.children.length === 2 && /成交量|成交额/.test(e.innerText)).slice(0,2);
  const first = cells[cells.length - 1];
  const cs2 = first ? getComputedStyle(first) : null;
  const out = {
    stH: Math.round(st.getBoundingClientRect().height),
    stPad: getComputedStyle(st).padding,
    stRowGap: getComputedStyle(st).rowGap,
    stColGap: getComputedStyle(st).columnGap,
    stRows: getComputedStyle(st).gridTemplateRows,
    stCols: getComputedStyle(st).gridTemplateColumns,
    stAlignContent: getComputedStyle(st).alignContent,
    stAlignItems: getComputedStyle(st).alignItems,
    stDisplay: getComputedStyle(st).display,
    cellBox: cs2 ? {
      h: Math.round(first.getBoundingClientRect().height),
      pad: cs2.padding,
      mar: cs2.margin,
      alignSelf: cs2.alignSelf,
      display: cs2.display,
    } : null,
    stText: (st.innerText||'').replace(/\\n/g,'|').slice(0,120),
    cells: cells.map((c) => {
      const cb = c.getBoundingClientRect();
      return {
        h: Math.round(cb.height),
        kids: [...c.children].map((k) => {
          const kb = k.getBoundingClientRect();
          const ks = getComputedStyle(k);
          return { text: k.textContent, h: Math.round(kb.height), fs: ks.fontSize, lh: ks.lineHeight, mt: ks.marginTop, mb: ks.marginBottom, fw: ks.fontWeight };
        }),
      };
    }),
  };
  return JSON.stringify(out);
})()
`;
const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
console.log(r.result.result.value);
ws.close();
proc.kill();
process.exit(0);
