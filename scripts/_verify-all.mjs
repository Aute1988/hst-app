/**
 * 综合验证 4 项需求
 *   1. A股/港股/美股都开放限价 + 市价
 *   2. 机构码提示文案已删除
 *   3. 横屏页切换股票 ⇒ K 线跟着切换
 *   4. mock 数据已注入各页面
 */
import { launch } from './_cdputil.mjs';

const RN = 'http://localhost:8081';
const b = await launch(9520);
const ev = b.ev;
let pass = 0;
let fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  ✅ ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  ❌ ' + name + (extra ? '  ' + extra : '')); }
};

// 登录状态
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

/* ---------------- 1. 限价 / 市价 ---------------- */
console.log('\n【需求1】A股/港股/美股都开放限价+市价');
for (const [label, mkt] of [['A股','CN'],['港股','HK'],['美股','US']]) {
  await ev(`location.href='${RN}/?audit=0&route=TradingHall'`);
  await new Promise((r) => setTimeout(r, 6000));
  const res = await ev(`(() => {
    // 切到该市场 tab
    const tabs=[...document.querySelectorAll('*')].filter(e=>e.children.length===0 && (e.textContent||'').trim()==='${mkt==='CN'?'A股':mkt==='HK'?'港股':'美股'}');
    return JSON.stringify({tabs:tabs.length});
  })()`);
  // 直接用 URL 参数进交易页更稳
  await ev(`location.href='${RN}/?route=Trade&mkt=${mkt}'`);
  await new Promise((r) => setTimeout(r, 6000));
  const info = await ev(`(() => {
    const txt=document.body.innerText;
    return JSON.stringify({
      hasLimit: txt.includes('限价单'),
      hasMarket: txt.includes('市价单'),
      limitOnlyMsg: txt.includes('仅支持市价单'),
    });
  })()`);
  const o = JSON.parse(info);
  check(`${label} 同时出现「限价单」和「市价单」`, o.hasLimit && o.hasMarket, JSON.stringify(o));
}

/* ---------------- 2. 机构码文案 ---------------- */
console.log('\n【需求2】删除「机构码 4~12 位字母或数字（如 HS8888），验证码 123456」');
await ev(`location.href='${RN}/?route=Auth'`);
await new Promise((r) => setTimeout(r, 6000));
const authTxt = await ev(`document.body.innerText`);
check('AuthScreen 无「如 HS8888」提示', !authTxt.includes('HS8888'), '');
check('AuthScreen 无「验证码 123456」提示', !authTxt.includes('验证码 123456'), '');
check('AuthScreen 仍保留「机构码」输入框', authTxt.includes('机构码'), '');

/* ---------------- 3. 横屏 K 线 ---------------- */
console.log('\n【需求3】横屏页切换股票 ⇒ K 线跟着切换');
await ev(`location.href='${RN}/?route=Landscape'`);
await new Promise((r) => setTimeout(r, 8000));
const scrollInfo = () => ev(`(() => {
  const c=[...document.querySelectorAll('*')].filter(e=>{
    const cs=getComputedStyle(e);
    return (cs.overflowX==='scroll'||cs.overflowX==='auto') && e.scrollWidth>e.clientWidth+100 && e.scrollWidth>5000;
  })[0];
  return c? Math.round(c.scrollLeft) : -1;
})()`);
const titleNow = () => ev(`document.body.innerText.split('\\n').filter(x=>x.trim()).slice(0,4).join(' | ')`);
const s0 = await scrollInfo();
const t0 = await titleNow();
console.log('  初始:', t0, ' scrollLeft=', s0);
for (const name of ['中国平安', '招商银行']) {
  const pos = await ev(`(() => {
    const els=[...document.querySelectorAll('*')].filter(x=>x.children.length===0 && (x.textContent||'').trim()===${JSON.stringify(name)});
    let best=null;
    for(const e of els){
      const r=e.getBoundingClientRect();
      if(r.width<=0||r.height<=0||r.left<0||r.top<0) continue;
      if(!best||r.width*r.height>best.area) best={x:r.left+r.width/2,y:r.top+r.height/2,area:r.width*r.height};
    }
    return best;
  })()`);
  if (!pos) { check('找到列表项「' + name + '」', false); continue; }
  await b.click(pos.x, pos.y);
  await new Promise((r) => setTimeout(r, 1800));
  const s1 = await scrollInfo();
  const t1 = await titleNow();
  check('点击「' + name + '」后 K 线翻页 (scrollLeft ' + s0 + '→' + s1 + ')', s1 !== s0, t1);
}
await b.shot('.tmp-v-landscape.png');

/* ---------------- 4. mock 数据 ---------------- */
console.log('\n【需求4】各页面 mock 数据');
const mockNames = ['工商银行', '中国移动', '甲骨文'];
for (const [name, route, param] of [
  ['交易大厅(榜单/列表)', 'TradingHall', ''],
  ['搜索页', 'Search', ''],
]) {
  await ev(`location.href='${RN}/?route=${route}${param}'`);
  await new Promise((r) => setTimeout(r, 6500));
  const t = await ev(`document.body.innerText`);
  const hit = mockNames.filter((n) => t.includes(n));
  console.log('  · ' + name + ' 命中 mock 标的: ' + (hit.length ? hit.join(',') : '无'));
}

b.proc.kill();
console.log('\n=== 通过 ' + pass + ' / 失败 ' + fail + ' ===');
process.exit(fail ? 1 : 0);
