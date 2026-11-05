// 单独验证：下单面板的限价单/市价单按钮（Trade 是 Modal，在 portal 里）
import { spawn } from 'node:child_process';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const proc = spawn(
  chrome,
  ['--headless=new', '--no-sandbox', '--remote-debugging-port=9393', '--window-size=390,844', 'about:blank'],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9393/json/list')).json();
const page = targets.find((t) => t.type === 'page');
const ws = new WS(page.webSocketDebuggerUrl);
let id = 0;
const pending = new Map();
const send = (method, params = {}) => {
  const msgId = ++id;
  ws.send(JSON.stringify({ id: msgId, method, params }));
  return new Promise((resolve) => pending.set(msgId, resolve));
};
ws.on('message', (raw) => {
  const m = JSON.parse(raw.toString());
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
});
await new Promise((r) => ws.on('open', r));
await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });

async function ev(expr) {
  const r = await send('Runtime.evaluate', { expression: `(() => { try { return (${expr}); } catch(e) { return 'ERR:'+e.message; } })()`, returnByValue: true });
  return r.result?.result?.value;
}
async function visit(route, wait = 11000) {
  await send('Page.navigate', { url: `http://localhost:8082/?route=${route}` });
  await new Promise((r) => setTimeout(r, wait));
}

for (const [code, label, expectLimit] of [
  ['600519', 'A股(应有市价+限价)', true],
  ['00700', '港股(应只有市价)', false],
  ['NVDA', '美股(应只有市价)', false],
]) {
  await visit(`Trade&code=${code}`);
  const info = await ev(`(() => {
    const all = [...document.querySelectorAll('*')];
    const pick = (w) => all.filter(e => e.children.length===0 && (e.textContent||'').trim()===w);
    const limit = pick('限价单'), market = pick('市价单');
    return {
      limit: limit.length, market: market.length,
      bodyHasLimit: (document.body.innerText||'').includes('限价单'),
      bodyHasMarket: (document.body.innerText||'').includes('市价单'),
      snippet: (document.body.innerText||'').split('\\n').filter(x=>/限价单|市价单|买入|卖出/.test(x)).slice(0,8).join(' | '),
    };
  })()`);
  const ok = info.limit === (expectLimit ? 1 : 0) && info.market === 1;
  console.log(`${label}: ${ok ? 'PASS' : 'FAIL'}`, JSON.stringify(info));
}

process.kill(proc.pid);
process.exit(0);
