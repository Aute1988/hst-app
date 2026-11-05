/**
 * 验证：港股/美股下单面板的「限价单 / 市价单」可真正切换
 */
import { launch } from './_cdputil.mjs';

const RN = 'http://localhost:8081';
const b = await launch(9521);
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

for (const [mkt, label] of [['HK','港股'],['US','美股']]) {
  await ev(`location.href='${RN}/?route=Trade&mkt=${mkt}'`);
  await new Promise((r) => setTimeout(r, 7000));

  const pills = () => ev(`(() => {
    const out=[];
    for(const t of ['限价单','市价单']){
      const els=[...document.querySelectorAll('*')].filter(e=>e.children.length===0 && (e.textContent||'').trim()===t);
      out.push({t, n:els.length, rect: els[0]? {x:Math.round(els[0].getBoundingClientRect().left), y:Math.round(els[0].getBoundingClientRect().top)}:null});
    }
    return JSON.stringify(out);
  })()`);

  const p0 = JSON.parse(await pills());
  console.log('\\n[' + label + '] 初始胶囊:', JSON.stringify(p0));
  if (!p0[0].rect) { console.log('  ❌ 未找到限价单胶囊'); continue; }

  await b.click(p0[0].rect.x + 20, p0[0].rect.y + 12);
  await new Promise((r) => setTimeout(r, 1200));

  // 切换后：价格输入框应出现（限价单有价格栏，市价单没有）
  const state = await ev(`(() => {
    const txt=document.body.innerText;
    return JSON.stringify({
      hasPrice: /价格/.test(txt),
      hasAmount: /数量/.test(txt),
      hasMarketOnly: txt.includes('仅支持市价单'),
      hasLimitPct: /委托价|限价/.test(txt),
    });
  })()`);
  console.log('  点击「限价单」后:', state);
  await b.shot('.tmp-trade-' + mkt + '.png');
}
b.proc.kill();
process.exit(0);
