/**
 * 验证：
 *   A. 搜索页输入关键词能命中 mock 标的
 *   B. 审计模式（?audit=1）下 mock 数据**不出现**（保持 1:1 基线）
 *   C. 各页面 mock 数据条目数增加
 */
import { launch } from './_cdputil.mjs';

const RN = 'http://localhost:8081';
const b = await launch(9522);
const ev = b.ev;

await ev(`location.href='${RN}/'`);
await new Promise((r) => setTimeout(r, 5000));
await ev(`(() => {
  try {
    const cur = JSON.parse(localStorage.getItem('hst.app') || '{}');
    const state = cur.state || {};
    state.user = { ...(state.user||{}), logged: true, phone: '13800138000' };
    state.account = { ...(state.account||{}), opened: true };
    localStorage.setItem('hst.app', JSON.stringify({ state, version: cur.version||0 }));
  } catch(e){}
  return 'ok';
})()`);

/* ---------- A. 搜索页 mock ---------- */
console.log('【A】搜索页 mock 标的');
await ev(`location.href='${RN}/?route=Search'`);
await new Promise((r) => setTimeout(r, 6500));
const inputPos = await ev(`(() => {
  const i=document.querySelector('input');
  if(!i) return null;
  const r=i.getBoundingClientRect();
  return {x:r.left+r.width/2, y:r.top+r.height/2};
})()`);
if (inputPos) {
  await b.click(inputPos.x, inputPos.y);
  await new Promise((r) => setTimeout(r, 400));
  // React 受控输入：用原生 setter + input 事件
  const typed = await ev(`(() => {
    const i=document.querySelector('input');
    if(!i) return 'no input';
    const setter=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set;
    setter.call(i, '工商银行');
    i.dispatchEvent(new Event('input', {bubbles:true}));
    return 'ok';
  })()`);
  await new Promise((r) => setTimeout(r, 1800));
  const t = await ev(`document.body.innerText`);
  console.log('  搜「工商银行」→ ' + (t.includes('工商银行') ? '✅ 命中' : '❌ 未命中') + '  (setter:' + typed + ')');
} else {
  console.log('  ❌ 未找到输入框');
}

/* ---------- B. 审计模式隔离 ---------- */
console.log('\n【B】审计模式（?audit=1）应不含 mock 数据');
/** 只存在于 mockData.ts 的标的（原型 QUOTES 里没有） */
const MOCK_ONLY = ['工商银行', '中国移动', '甲骨文', '赛富时', 'Palantir', 'Coinbase', '星宸科技', '盛科通信'];
for (const [name, route] of [['交易大厅','TradingHall'],['榜单','Rank'],['我的资产','MyFunds'],['活动中心','Activity']]) {
  await ev(`location.href='${RN}/?audit=1&route=${route}'`);
  await new Promise((r) => setTimeout(r, 7000));
  const t = await ev(`document.body.innerText`);
  const mockHit = MOCK_ONLY.filter((n) => t.includes(n));
  console.log('  · ' + name + ' audit 模式含 mock 标的: ' + (mockHit.length ? '❌ ' + mockHit.join(',') : '✅ 无'));
}

/* ---------- C. 普通模式 mock ---------- */
console.log('\n【C】普通模式（mock 开启）应含 mock 数据');
for (const [name, route] of [['交易大厅','TradingHall'],['榜单','Rank'],['我的资产','MyFunds'],['活动中心','Activity']]) {
  await ev(`location.href='${RN}/?route=${route}'`);
  await new Promise((r) => setTimeout(r, 7000));
  const t = await ev(`document.body.innerText`);
  const mockHit = MOCK_ONLY.filter((n) => t.includes(n));
  console.log('  · ' + name + ': ' + (mockHit.length ? '✅ ' + mockHit.join(',') : '— 无命中'));
}

b.proc.kill();
process.exit(0);
