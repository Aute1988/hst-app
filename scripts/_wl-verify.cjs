/**
 * 精确核实 PUT /user/watchlist 的真实语义
 * 1) 传子集：其余项会被删，还是只是被移到后面？
 * 2) 传指数码（sh000001）：静默丢弃 还是 报错？
 * 3) 传真正无效的码：40001？
 * 4) 模拟**真实前端** toFront/toBack 后的 payload 是否可用
 */
const C = require('./_wl-core.cjs');
const { createAccount, useAccount } = require('./_wl-core.cjs');

const show = async (tag) => {
  const r = await C.get('/user/watchlist');
  const l = (r.data?.list ?? []).map((x) => x.code);
  console.log('   ' + tag, JSON.stringify(l));
  return l;
};

(async () => {
  const acc = await createAccount('wlx');
  await useAccount(acc);

  for (const c of ['sh600519', 'hk00700', 'gb_aapl']) await C.post('/user/watchlist', { code: c });
  await show('初始:');

  console.log('\n[1] PUT 子集 ["hk00700"]（只有 1 项，其余 2 项还在吗？）');
  let r = await C.put('/user/watchlist', { codes: ['hk00700'] });
  console.log('   code=', r.code, r.message, '回显', JSON.stringify(r.data));
  await show('   实际:');

  console.log('\n[2] PUT 含指数码 ["sh000001","hk00700","sh600519","gb_aapl"]');
  r = await C.put('/user/watchlist', { codes: ['sh000001', 'hk00700', 'sh600519', 'gb_aapl'] });
  console.log('   code=', r.code, r.message, '回显', JSON.stringify(r.data));
  await show('   实际:');

  console.log('\n[3] PUT 含真正无效的码 ["gb_gb_aapl","hk00700"]');
  r = await C.put('/user/watchlist', { codes: ['gb_gb_aapl', 'hk00700'] });
  console.log('   code=', r.code, r.message, '回显', JSON.stringify(r.data));
  await show('   实际:');

  console.log('\n[4] PUT 含不存在的纯 A 股码 ["000001"]');
  r = await C.put('/user/watchlist', { codes: ['000001'] });
  console.log('   code=', r.code, r.message, '回显', JSON.stringify(r.data));
  await show('   实际:');

  console.log('\n[5] 模拟真实前端：GET -> toFront -> toBack -> PUT');
  const list = await C.get('/user/watchlist');
  const frontCodes = (list.data?.list ?? []).map((w) => w.code);
  console.log('   GET 原始:', JSON.stringify(frontCodes));

  // 复刻 src/api/codeAdapter.ts 的 toFront / toBack
  const back2front = new Map();
  const front2back = new Map();
  function toFront(b) {
    if (!b) return b;
    const known = back2front.get(b);
    if (known) return known;
    let g = null;
    const gb = /^gb_([A-Za-z][A-Za-z.\-]{0,9})$/.exec(b);
    if (gb) g = gb[1].toUpperCase();
    else if (/^(?:sh|sz|bj)\d{6}$/i.test(b)) g = b.slice(2).toLowerCase();
    else if (/^(?:us)?([A-Z][A-Z.\-]{0,9})$/i.test(b) && !b.includes('_') && !b.startsWith('hk') && !b.startsWith('rt_')) g = b.replace(/^us/, '').toUpperCase();
    else if (/^hk(\d{4,5})$/i.test(b)) g = b.slice(2);
    if (g) { back2front.set(b, g); if (!front2back.has(g)) front2back.set(g, b); return g; }
    return b;
  }
  function toBack(f) {
    if (!f) return f;
    const known = front2back.get(f);
    if (known) return known;
    if (/^(?:sh|sz|bj|us|hk|rt_hk|hf_|gb_\$)/i.test(f)) return f;
    let g = f;
    if (/^\d{6}$/.test(f)) g = (/^[69]/.test(f) ? 'sh' : 'sz') + f;
    else if (/^\d{4,5}$/.test(f)) g = 'hk' + f.padStart(5, '0');
    else if (/^[A-Z][A-Z.\-]{0,9}$/i.test(f)) g = 'gb_' + f.toLowerCase();
    if (g !== f) front2back.set(f, g);
    return g;
  }

  const front = frontCodes.map(toFront);
  console.log('   toFront 后 :', JSON.stringify(front));
  const payload = front.map(toBack);
  console.log('   toBack 后  :', JSON.stringify(payload));

  r = await C.put('/user/watchlist', { codes: payload });
  console.log('   PUT =>', r.code, r.message, '回显', JSON.stringify(r.data));
  await show('   实际:');

  console.log('\n[6] 置顶：把美股 AAPL 挪到最前');
  const moved = ['AAPL', ...front.filter((c) => c !== 'AAPL')];
  const movedPayload = moved.map(toBack);
  console.log('   payload:', JSON.stringify(movedPayload));
  r = await C.put('/user/watchlist', { codes: movedPayload });
  console.log('   PUT =>', r.code, r.message, '回显', JSON.stringify(r.data));
  await show('   实际:');
})();
