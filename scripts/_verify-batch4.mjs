// 验证：轮播不可点击 + IPO 只保留现金认购 + 开户证件类型切换
import { spawn } from 'node:child_process';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const proc = spawn(
  chrome,
  ['--headless=new', '--no-sandbox', '--remote-debugging-port=9394', '--window-size=390,844', 'about:blank'],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9394/json/list')).json();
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

// ---------- 1. 轮播不可点击 ----------
console.log('===== 轮播不可点击 =====');
await visit('Tabs');
await new Promise((r) => setTimeout(r, 2500));
await ev(`(() => { const tabs=[...document.querySelectorAll('[role=tab]')]; const t=tabs.find(x=>(x.textContent||'').trim()==='我的'); if(t) t.click(); return 'ok'; })()`);
await new Promise((r) => setTimeout(r, 3000));
const car = await ev(`(() => {
  const root = document.querySelector('[data-testid="route-Tabs"]');
  const tag = [...root.querySelectorAll('*')].find(e => (e.textContent||'').trim()==='新人专享' && e.children.length===0);
  if (!tag) return 'NO_TAG';
  // 往上找到带 onClick / role=button 的祖先
  let p = tag, clickable = null;
  for (let i=0;i<8 && p;i++) {
    const rn = p.getAttribute && p.getAttribute('role');
    const aria = p.getAttribute && p.getAttribute('aria-label');
    const hasClick = p.onclick || rn === 'button' || rn === 'link' || rn === 'tab' || (aria && /立即开户|新人/.test(aria));
    if (hasClick) { clickable = { tag: p.tagName, role: rn, aria, cls: (p.className||'').toString().slice(0,80) }; break; }
    p = p.parentElement;
  }
  return { clickableAncestor: clickable };
})()`);
console.log('  可点击祖先 =', JSON.stringify(car));
// 点击轮播卡片，看有没有发生路由跳转
const before = await ev(`[...document.querySelectorAll('[data-testid^="route-"]')].map(e=>e.getAttribute('data-testid')).join(',')`);
await ev(`(() => {
  const root = document.querySelector('[data-testid="route-Tabs"]');
  const tag = [...root.querySelectorAll('*')].find(e => (e.textContent||'').trim()==='新人专享' && e.children.length===0);
  if (tag) { tag.click(); }
  return 'clicked';
})()`);
await new Promise((r) => setTimeout(r, 2500));
const after = await ev(`[...document.querySelectorAll('[data-testid^="route-"]')].map(e=>e.getAttribute('data-testid')).join(',')`);
console.log('  点击前路由 =', before);
console.log('  点击后路由 =', after, '（应不变）');
console.log('  结论 =', before === after ? 'PASS 不可点击' : 'FAIL 发生了跳转');

// ---------- 2. IPO 现金认购 ----------
console.log('\n===== IPO 认购方式 =====');
await visit('Ipo');
await new Promise((r) => setTimeout(r, 3000));
const ipoBtn = await ev(`(() => {
  const all=[...document.querySelectorAll('*')];
  const b=all.filter(e=>e.children.length===0 && (e.textContent||'').trim()==='立即认购');
  if(!b.length) return 'NO_BTN';
  b[0].click();
  return 'clicked';
})()`);
console.log('  点击立即认购 =', ipoBtn);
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

// ---------- 3. 开户：切换开户市场 → 证件类型变化 ----------
console.log('\n===== 开户证件随市场变化 =====');
await visit('OpenAccount&step=0');
const docByMkt = {};
for (const [label, expect] of [
  ['A股账户', '居民身份证'],
  ['港股账户', '港澳通行证'],
  ['美股账户', '护照'],
]) {
  const r = await ev(`(() => {
    const root = document.querySelector('[data-testid="route-OpenAccount"]');
    const all=[...root.querySelectorAll('*')];
    // 找到「开户市场」那个 select 的当前值并改它
    const sels=[...root.querySelectorAll('select')];
    const sel = sels.find(s => {
      const opt = s.querySelector('option[value="${label}"]') || [...s.options].find(o=>o.textContent.trim()==='${label}');
      return !!opt;
    });
    if(!sel) return {err:'no-select', n:sels.length};
    const opt=[...sel.options].find(o=>o.textContent.trim()==='${label}');
    if(!opt) return {err:'no-opt'};
    const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype,'value').set;
    setter.call(sel, opt.value);
    sel.dispatchEvent(new Event('change', {bubbles:true}));
    return {ok:true, n:sels.length};
  })()`);
  await new Promise((x) => setTimeout(x, 1800));
  const txt = await ev(`(() => {
    const root = document.querySelector('[data-testid="route-OpenAccount"]');
    return root.innerText;
  })()`);
  docByMkt[label] = {
    hasExpected: txt.includes('${expect}'),
    hasIdCardLabel: txt.includes('身份证号码'),
    hasDocLabel: txt.includes('证件号码'),
    hasFace: txt.includes('人脸识别'),
    snippet: txt.split('\\n').filter(x=>x.trim()).slice(4, 12).join(' | '),
  };
}
for (const k of Object.keys(docByMkt)) {
  const d = docByMkt[k];
  console.log(`  ${k}: 证件=${d.hasExpected ? 'PASS' : 'FAIL'} 身份证号码=${d.hasIdCardLabel} 证件号码=${d.hasDocLabel} 人脸识别=${d.hasFace}`);
  console.log(`     ${d.snippet}`);
}

process.kill(proc.pid);
process.exit(0);
