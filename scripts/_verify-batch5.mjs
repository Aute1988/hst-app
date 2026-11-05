// 验证 2：IPO 现金认购 + 开户证件随市场切换（点击式下拉）
import { spawn } from 'node:child_process';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const proc = spawn(
  chrome,
  ['--headless=new', '--no-sandbox', '--remote-debugging-port=9395', '--window-size=390,844', 'about:blank'],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9395/json/list')).json();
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
/** 点击文本完全等于 txt 的元素 */
async function clickText(txt, scope) {
  return await ev(`(() => {
    const root = ${scope ? `document.querySelector('[data-testid="route-${scope}"]')` : 'document.body'};
    if(!root) return 'NO_ROOT';
    const els=[...root.querySelectorAll('*')].filter(e=>e.children.length===0 && (e.textContent||'').trim()===${JSON.stringify(txt)});
    if(!els.length) return 'NOT_FOUND';
    els[0].click();
    return 'clicked';
  })()`);
}

// ---------- IPO ----------
console.log('===== IPO 认购方式 =====');
await visit('Ipo');
await new Promise((r) => setTimeout(r, 2500));
console.log('  点「立即认购」=', await clickText('立即认购', 'Ipo'));
await new Promise((r) => setTimeout(r, 2500));
const ipoTxt = await ev(`(() => {
  const t = document.body.innerText || '';
  return {
    hasCash: t.includes('现金认购'),
    hasFinancing: t.includes('融资认购'),
    snippet: t.split('\\n').filter(x=>/认购方式|现金认购|融资认购|认购手数|确认认购/.test(x)).join(' | '),
  };
})()`);
console.log('  ', JSON.stringify(ipoTxt));
console.log('  结论 =', ipoTxt.hasCash && !ipoTxt.hasFinancing ? 'PASS 只有现金认购' : 'FAIL');

// ---------- 开户 ----------
console.log('\n===== 开户证件随市场变化 =====');
for (const [label, expect] of [
  ['A股账户', '居民身份证'],
  ['港股账户', '港澳通行证'],
  ['美股账户', '护照'],
]) {
  await visit('OpenAccount&step=0');
  // 打开「开户市场」下拉
  const opened = await ev(`(() => {
    const root = document.querySelector('[data-testid="route-OpenAccount"]');
    const els=[...root.querySelectorAll('*')].filter(e=>e.children.length===0 && (e.textContent||'').trim()==='综合账户（A股+港股+美股）');
    if(!els.length) return 'NO_VAL';
    els[0].click(); return 'opened';
  })()`);
  await new Promise((r) => setTimeout(r, 1200));
  const picked = await clickText(label);
  await new Promise((r) => setTimeout(r, 1800));
  const txt = await ev(`(() => {
    const root = document.querySelector('[data-testid="route-OpenAccount"]');
    return root ? root.innerText : 'NO_ROOT';
  })()`);
  const lines = txt.split('\n').map((x) => x.trim()).filter(Boolean);
  console.log(`  ${label}: opened=${opened} picked=${picked}`);
  console.log(`     证件「${expect}」= ${txt.includes(expect) ? 'PASS' : 'FAIL'} | 「身份证号码」=${txt.includes('身份证号码')} | 「证件号码」=${txt.includes('证件号码')} | 「人脸识别」=${txt.includes('人脸识别')}`);
  console.log(`     行: ${lines.slice(0, 16).join(' | ')}`);
}

process.kill(proc.pid);
process.exit(0);
