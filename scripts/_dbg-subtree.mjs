/**
 * 调试：并排 dump 原型 / RN 某一子树的**盒几何**，
 * 用于定位布局差异（高度、间距）。
 *
 * 用法: node scripts/_dbg-subtree.mjs <原型Fn名> <RN路由名> <选择器>
 *   选择器为原型侧的关键选择器（如 '.fhero'）；RN 侧取第 N 个同 role 的元素。
 */
import { spawn } from 'node:child_process';

const FN = process.argv[2] ?? '新股IPO';
const ROUTE = process.argv[3] ?? 'Ipo';
const PORT = 9390;

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

async function launch(port) {
  const proc = spawn(
    chrome,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--hide-scrollbars',
      `--remote-debugging-port=${port}`,
      '--window-size=390,844',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  await new Promise((r) => setTimeout(r, 2500));
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page = targets.find((t) => t.type === 'page');
  const { default: WS } = await import('ws');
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
  async function evaluate(expression) {
    const res = await send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.result?.exceptionDetails) {
      return { __err: res.result.exceptionDetails.exception?.description };
    }
    return res.result?.result?.value;
  }
  return { proc, ws, send, evaluate };
}

/** dump 一个子树的盒几何 */
const DUMP = `
((sel) => {
  const root = sel();
  if (!root) return 'no root';
  const base = root.getBoundingClientRect();
  const out = [];
  const walk = (el, d) => {
    if (d > 3) return;
    for (const c of el.children) {
      const r = c.getBoundingClientRect();
      const cs = getComputedStyle(c);
      const own = [...c.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent.trim()).join('').slice(0,18);
      out.push('  '.repeat(d)
        + (c.tagName.toLowerCase() + (c.className && typeof c.className==='string' ? '.'+c.className.split(' ').slice(0,2).join('.') : '')).padEnd(34)
        + ' y=' + (r.y-base.y).toFixed(1).padStart(6)
        + ' h=' + r.height.toFixed(1).padStart(6)
        + ' w=' + r.width.toFixed(1).padStart(6)
        + ' pt=' + cs.paddingTop.padStart(6) + ' pb=' + cs.paddingBottom.padStart(6)
        + ' mt=' + cs.marginTop.padStart(6) + ' mb=' + cs.marginBottom.padStart(6)
        + ' lh=' + cs.lineHeight.padStart(7) + ' fs=' + cs.fontSize.padStart(6)
        + ' disp=' + cs.display.padEnd(7)
        + ' txt=' + own);
      walk(c, d+1);
    }
  };
  const br = getComputedStyle(root);
  out.unshift('ROOT'.padEnd(34) + ' h=' + base.height.toFixed(1).padStart(6)
    + ' pt=' + br.paddingTop + ' pb=' + br.paddingBottom + ' disp=' + br.display);
  walk(root, 1);
  return out.join('\\n');
})`;

/* ---------------- 原型 ---------------- */
const p = await launch(PORT);
await p.send('Page.navigate', {
  url: 'file:///D:/Users/Administrator/Desktop/hst/index.html',
});
await new Promise((r) => setTimeout(r, 2200));
await p.evaluate(`(() => {
  document.documentElement.style.setProperty('--z','1');
  try { localStorage.setItem('hst_logged','1'); localStorage.setItem('hst_opened','1'); S.logged=true; S.opened=true; } catch(e){}
  F[${JSON.stringify(FN)}]();
  return 'ok';
})()`);
await new Promise((r) => setTimeout(r, 500));
const protoDump = await p.evaluate(
  `${DUMP}(() => { const s=document.querySelectorAll('#app .sub'); const last=s[s.length-1]; return last.querySelector('.fbody').firstElementChild; })`,
);
p.ws.close();
p.proc.kill();

/* ---------------- RN ---------------- */
const r = await launch(PORT + 1);
await r.send('Page.navigate', { url: 'http://localhost:8081/?route=' + ROUTE });
await new Promise((res) => setTimeout(res, 10000));
const rnDump = await r.evaluate(
  `${DUMP}(() => { const root=document.querySelector('[data-testid="route-${ROUTE}"]'); const sc=[...root.querySelectorAll('*')].find(e=>getComputedStyle(e).overflowY==='auto'); return sc.firstElementChild; })`,
);
r.ws.close();
r.proc.kill();

console.log('=== 原型 ===');
console.log(protoDump);
console.log('\n=== RN ===');
console.log(rnDump);
process.exit(0);
