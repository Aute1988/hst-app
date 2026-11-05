// 验证：A股限价单按市价成交 + 充值提交生成订单
import { spawn } from 'node:child_process';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const proc = spawn(
  chrome,
  ['--headless=new', '--no-sandbox', '--remote-debugging-port=9397', '--window-size=390,844', 'about:blank'],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9397/json/list')).json();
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
async function visit(route, wait = 12000) {
  await send('Page.navigate', { url: `http://localhost:8082/?route=${route}` });
  await new Promise((r) => setTimeout(r, wait));
}

// ---------- A股限价单 → 按市价成交 ----------
console.log('===== A股限价单按市价成交 =====');
await visit('Trade&code=600519');
await new Promise((r) => setTimeout(r, 2500));
const before = await ev(`(() => {
  const all=[...document.querySelectorAll('*')];
  const inp = all.find(e=>e.tagName==='INPUT');
  const priceLabel = [...all].find(e=>e.children.length===0 && (e.textContent||'').trim()==='价格');
  const row = priceLabel ? priceLabel.parentElement : null;
  const priceInput = row ? [...row.querySelectorAll('input')][0] : null;
  return { priceInputVal: priceInput ? priceInput.value : 'N/A' };
})()`);
console.log('  限价单默认价格输入 =', JSON.stringify(before));
// 把限价改成 1.00（远低于市价），提交后看订单价格
await ev(`(() => {
  const all=[...document.querySelectorAll('*')];
  const priceLabel = [...all].find(e=>e.children.length===0 && (e.textContent||'').trim()==='价格');
  const row = priceLabel ? priceLabel.parentElement : null;
  const priceInput = row ? [...row.querySelectorAll('input')][0] : null;
  if(!priceInput) return 'NO_INPUT';
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set;
  setter.call(priceInput, '1');
  priceInput.dispatchEvent(new Event('input',{bubbles:true}));
  return 'set';
})()`);
await new Promise((r) => setTimeout(r, 1200));
const afterSet = await ev(`(() => {
  const all=[...document.querySelectorAll('*')];
  const priceLabel = [...all].find(e=>e.children.length===0 && (e.textContent||'').trim()==='价格');
  const row = priceLabel ? priceLabel.parentElement : null;
  const priceInput = row ? [...row.querySelectorAll('input')][0] : null;
  return { val: priceInput ? priceInput.value : 'N/A' };
})()`);
console.log('  改成 1 之后 =', JSON.stringify(afterSet));

// 提交（点「买入」按钮）
await ev(`(() => {
  const all=[...document.querySelectorAll('*')];
  const btns = all.filter(e=>e.children.length===0 && (e.textContent||'').trim()==='买入');
  if(!btns.length) return 'NO_BTN';
  btns[btns.length-1].click();
  return 'submitted';
})()`);
await new Promise((r) => setTimeout(r, 3000));
const ord = await ev(`(() => {
  const key='hst.app';
  const cur=JSON.parse(localStorage.getItem(key)||'{}');
  const orders=(cur.state&&cur.state.orders)||[];
  const first=orders[0];
  return { count: orders.length, first: first ? {code:first.code, type:first.type, price:first.price, qty:first.qty, status:first.status} : null };
})()`);
console.log('  提交后最新订单 =', JSON.stringify(ord));
console.log('  结论 =', ord.first && ord.first.price > 100 ? 'PASS 按市价成交（价格不是 1）' : 'CHECK 需人工确认');

// ---------- 充值提交生成订单 ----------
console.log('\n===== 充值提交生成充值订单 =====');
await visit('Deposit');
await new Promise((r) => setTimeout(r, 2500));
const dep = await ev(`(() => {
  const root=document.querySelector('[data-testid="route-Deposit"]');
  const inp=[...root.querySelectorAll('input')].find(i=>i.type==='text'||!i.type);
  if(!inp) return 'NO_INPUT';
  const setter=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set;
  setter.call(inp,'8888');
  inp.dispatchEvent(new Event('input',{bubbles:true}));
  return 'typed';
})()`);
console.log('  输入金额 =', dep);
await new Promise((r) => setTimeout(r, 1200));
await ev(`(() => {
  const root=document.querySelector('[data-testid="route-Deposit"]');
  const b=[...root.querySelectorAll('*')].find(e=>e.children.length===0 && (e.textContent||'').trim()==='提交转入通知');
  if(!b) return 'NO_BTN'; b.click(); return 'submitted';
})()`);
await new Promise((r) => setTimeout(r, 3000));
const depOrd = await ev(`(() => {
  const key='hst.app';
  const cur=JSON.parse(localStorage.getItem(key)||'{}');
  const list=(cur.state&&cur.state.depositOrders)||[];
  const first=list[0];
  return { count:list.length, first: first?{currency:first.currency,amount:first.amount,status:first.status,createdAt:!!first.createdAt}:null };
})()`);
console.log('  充值订单 =', JSON.stringify(depOrd));
console.log('  结论 =', depOrd.count > 0 ? 'PASS 已生成充值订单' : 'FAIL 未生成');

process.kill(proc.pid);
process.exit(0);
