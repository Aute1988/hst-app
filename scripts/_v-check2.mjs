/**
 * 临时核验脚本（暗色主题）：资讯页标签文字 / 频道管理图标 / 详情页资金流类型文字。
 */
import { spawn } from 'node:child_process';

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
await send('Page.addScriptToEvaluateOnNewDocument', {
  source:
    "try{localStorage.setItem('hst.theme',JSON.stringify({name:'dark',riseFall:'redUp',fontSizeLevel:'normal'}))}catch(e){}",
});

// ---- 资讯页 ----
await send('Page.navigate', { url: 'http://localhost:8082/?route=News' });
await new Promise((r) => setTimeout(r, 10000));

const news = await send('Runtime.evaluate', {
  expression: `(() => {
  const out = [];
  document.querySelectorAll('div').forEach((d) => {
    const t = (d.textContent || '').trim();
    if (['特朗普媒体科技集团','南方沙特','穆迪','标普500指数'].includes(t)) {
      const cs = getComputedStyle(d);
      out.push('TAG ' + t + ' | color=' + cs.color + ' | bg=' + getComputedStyle(d.parentElement).backgroundColor);
    }
  });
  const svgs = [...document.querySelectorAll('svg')].filter((s) => s.getAttribute('viewBox') === '0 0 28 24');
  svgs.forEach((s) => {
    const p = s.querySelector('path');
    if (p) out.push('MORE fill=' + (p.getAttribute('fill') || getComputedStyle(p).fill));
  });
  return out.join('\\n');
})()`,
  returnByValue: true,
});
console.log('=== NEWS ===');
console.log(news.result?.result?.value);

// ---- 详情页资金流向 ----
await send('Page.navigate', { url: 'http://localhost:8082/?route=Detail&code=00700' });
await new Promise((r) => setTimeout(r, 11000));

const detail = await send('Runtime.evaluate', {
  expression: `(() => {
  const out = [];
  const all = [...document.querySelectorAll('div')];
  for (const label of ['超大单','大单','中单','小单','合计']) {
    const e = all.find((x) => x.children.length === 0 && (x.textContent||'').trim() === label);
    if (e) {
      const cs = getComputedStyle(e);
      out.push('SF ' + label + ' | color=' + cs.color + ' | parentBg=' + getComputedStyle(e.parentElement.parentElement).backgroundColor);
    } else out.push('SF ' + label + ' | NOT FOUND');
  }
  return out.join('\\n');
})()`,
  returnByValue: true,
});
console.log('=== DETAIL ===');
console.log(detail.result?.result?.value);

// ---- 横屏页 ----
await send('Page.navigate', { url: 'http://localhost:8082/?route=Landscape' });
await new Promise((r) => setTimeout(r, 9000));

const ls = await send('Runtime.evaluate', {
  expression: `(() => {
  const root = document.querySelector('[data-testid="route-Landscape"]');
  if (!root) return 'NO-ROOT';
  const rot = [...root.querySelectorAll('div')].find((e) => getComputedStyle(e).transform.includes('matrix(0'));
  const svgs = [...root.querySelectorAll('svg')].map((s) => { const b = s.getBoundingClientRect(); return Math.round(b.width) + 'x' + Math.round(b.height) + '@' + Math.round(b.left) + ',' + Math.round(b.top); });
  const r = root.getBoundingClientRect();
  return 'ROOT ' + Math.round(r.width) + 'x' + Math.round(r.height) + '@' + Math.round(r.left) + ',' + Math.round(r.top)
    + '\\nROT ' + (rot ? 'yes' : 'no')
    + '\\nSVGS ' + svgs.join(' | ')
    + '\\nTEXT ' + (root.innerText||'').slice(0,200).replace(/\\n/g,' / ');
})()`,
  returnByValue: true,
});
console.log('=== LANDSCAPE ===');
console.log(ls.result?.result?.value);

proc.kill();
process.exit(0);
