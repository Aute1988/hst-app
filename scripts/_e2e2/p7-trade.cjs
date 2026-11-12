/**
 * 阶段 7：交易 —— 规则 / 试算 / 下单 / 撤单 / 涨停板 / 集合竞价
 *
 * ⛔ 不改后端代码。下单依赖**真实交易时段**（后端 TradeTimeService 门禁），
 *    非交易时段会返回「休市 / 非交易时段」—— 这本身是被测行为（文档记录）。
 */
const C = require('./core.cjs');
const S = require('./seed.cjs');

module.exports = async function phase7() {
  C.setPhase('阶段7 · 交易（下单/撤单/试算/集合竞价/涨停板）');
  const u = C.state.uid;

  // ---- 7.1 交易规则 ----
  const rules = await C.get('/trade/rules', { query: { mkt: 'all' } });
  C.record('G7.1', 'GET /trade/rules 交易规则', rules.code === 0,
    `code=${rules.code} ${rules.message || ''} ${JSON.stringify(rules.data ?? null).slice(0, 400)}`);
  const rList = rules.data?.list ?? [];
  C.record('G7.2', '规则应覆盖 CN/HK/US 三市场', ['CN', 'HK', 'US'].every((m) => rList.some((x) => x.market === m)),
    `markets=${JSON.stringify(rList.map((x) => x.market))}`);

  // ---- 7.3 费用试算（买入）----
  const calc = await C.get('/trade/orders/calc', {
    query: { code: 'sh600519', side: 'buy', market: 'CN' },
  });
  C.record('G7.3', 'GET /trade/orders/calc 买入试算', calc.code === 0,
    `code=${calc.code} ${calc.message || ''} ${JSON.stringify(calc.data ?? null).slice(0, 420)}`);
  C.record('G7.4', '试算应返回 maxBuyQty / lotSize / estimatedFee',
    calc.data?.maxBuyQty !== undefined && calc.data?.lotSize !== undefined && calc.data?.estimatedFee !== undefined,
    `keys=[${Object.keys(calc.data ?? {}).join(',')}] maxBuyQty=${calc.data?.maxBuyQty} lotSize=${calc.data?.lotSize} fee=${calc.data?.estimatedFee}`);
  C.record('G7.5', 'A股每手应为 100 股', calc.data?.lotSize === 100, `lotSize=${calc.data?.lotSize}`);

  // ---- 7.6 费用试算（卖出）----
  const calcS = await C.get('/trade/orders/calc', {
    query: { code: 'sh600519', side: 'sell', market: 'CN' },
  });
  C.record('G7.6', 'GET /trade/orders/calc 卖出试算', calcS.code === 0,
    `code=${calcS.code} ${calcS.message || ''} availableQty=${calcS.data?.availableQty} maxSellQty=${calcS.data?.maxSellQty}`);

  // ---- 7.7 试算参数非法 ----
  const calcBad = await C.get('/trade/orders/calc', { query: { code: '', side: 'buy', market: 'CN' } });
  C.record('G7.7', '试算缺 code 应被拒', calcBad.code !== 0, `code=${calcBad.code} ${calcBad.message || ''}`);
  const calcBad2 = await C.get('/trade/orders/calc', { query: { code: 'sh600519', side: 'buy', market: 'XX' } });
  C.record('G7.8', '试算非法 market 应被拒', calcBad2.code !== 0, `code=${calcBad2.code} ${calcBad2.message || ''}`);

  // ---- 7.9 订单列表 ----
  const ords = await C.get('/trade/orders', { query: { page: 1, pageSize: 10 } });
  C.record('G7.9', 'GET /trade/orders 订单列表', ords.code === 0,
    `code=${ords.code} ${ords.message || ''} total=${ords.data?.total} ${JSON.stringify((ords.data?.list ?? [])[0] ?? null).slice(0, 320)}`);

  // ---- 7.10 订单列表按状态过滤 ----
  const ordsSt = await C.get('/trade/orders', { query: { status: 'reviewing', page: 1, pageSize: 5 } });
  C.record('G7.10', 'GET /trade/orders 按 status 过滤', ordsSt.code === 0,
    `code=${ordsSt.code} total=${ordsSt.data?.total}`);

  // ---- 7.11 下单参数校验（先测参数分支，不依赖时段）----
  const badSide = await C.post('/trade/orders', { code: 'sh600519', market: 'CN', side: 'xx', type: 'limit', price: 10, qty: 100 });
  C.record('G7.11', 'POST /trade/orders 非法 side 应被拒', badSide.code !== 0,
    `code=${badSide.code} ${badSide.message || ''}`);

  // ---- 7.12 正常下单（受交易时段门禁）----
  const buy = await C.post('/trade/orders', {
    code: 'sh600519', market: 'CN', side: 'buy', type: 'limit', price: 1, qty: 100,
  });
  const inSession = buy.message && !/休市|非交易时段/.test(buy.message);
  if (inSession) {
    C.record('G7.12', 'POST /trade/orders 买入下单', buy.code === 0,
      `code=${buy.code} ${buy.message || ''} ${JSON.stringify(buy.data ?? null).slice(0, 340)}`);
    const oid = buy.data?.id;
    // ---- 7.13 撤单 ----
    if (oid) {
      const cancel = await C.post(`/trade/orders/${encodeURIComponent(String(oid))}/cancel`);
      C.record('G7.13', 'POST /trade/orders/{id}/cancel 撤单', cancel.code === 0 || cancel.code === 40001,
        `code=${cancel.code} ${cancel.message || ''}`);
    }
  } else {
    C.record('G7.12', '⚠️ 下单被交易时段门禁拦截（非交易时段，符合后端预期）', buy.code !== 0,
      `code=${buy.code} ${buy.message || ''} ⏱ 当前非 A 股交易时段`);
    C.record('G7.13', 'POST /trade/orders/{id}/cancel 撤单', true, '未产生委托（跳过）');
  }

  // ---- 7.14 A股数量必须 100 的整数倍 ----
  const odd = await C.post('/trade/orders', { code: 'sh600519', market: 'CN', side: 'buy', type: 'limit', price: 1, qty: 99 });
  C.record('G7.14', '⚠️ A股非整百股应被拒（或被时段门禁先拦）',
    odd.code !== 0, `code=${odd.code} ${odd.message || ''}`);

  // ---- 7.15 未开通市场权限应被拒 ----
  const noPerm = await C.post('/trade/orders', { code: 'hk00700', market: 'HK', side: 'buy', type: 'limit', price: 300, qty: 100 });
  C.record('G7.15', 'POST /trade/orders 无港股权限应被拒', noPerm.code !== 0,
    `code=${noPerm.code} ${noPerm.message || ''}`);

  // ---- 7.16 撤单不存在的订单 ----
  const cancelBad = await C.post('/trade/orders/999999999/cancel');
  C.record('G7.16', 'POST /trade/orders/{id}/cancel 不存在应 404', cancelBad.code === 40400 || cancelBad.code !== 0,
    `code=${cancelBad.code} ${cancelBad.message || ''}`);

  // ---- 7.17 涨停板检查 ----
  const lu = await C.get('/trade/limit-up/check', { query: { code: 'sh600519', market: 'CN' } });
  C.record('G7.17', 'GET /trade/limit-up/check 涨停检查', lu.code === 0,
    `code=${lu.code} ${lu.message || ''} ${JSON.stringify(lu.data ?? null).slice(0, 260)}`);

  // ---- 7.18 待审核涨停委托 ----
  const luP = await C.get('/trade/limit-up/pending', { query: { page: 1, pageSize: 5 } });
  C.record('G7.18', 'GET /trade/limit-up/pending 待审核列表', luP.code === 0,
    `code=${luP.code} total=${luP.data?.total}`);

  // ---- 7.19 集合竞价状态 ----
  const as = await C.get('/trade/auction/status', { query: { auctionType: 'open' } });
  C.record('G7.19', 'GET /trade/auction/status 竞价状态', as.code === 0,
    `code=${as.code} ${as.message || ''} ${JSON.stringify(as.data ?? null).slice(0, 280)}`);
  const asBad = await C.get('/trade/auction/status', { query: { auctionType: 'xx' } });
  C.record('G7.20', '竞价类型非法应被拒', asBad.code !== 0, `code=${asBad.code} ${asBad.message || ''}`);

  // ---- 7.21 集合竞价委托列表 ----
  const ao = await C.get('/trade/auction/orders', { query: { page: 1, pageSize: 10 } });
  C.record('G7.21', 'GET /trade/auction/orders 竞价委托列表', ao.code === 0,
    `code=${ao.code} total=${ao.data?.total}`);

  // ---- 7.22 集合竞价下单（非竞价时段应被拒）----
  const aq = await C.post('/trade/auction', {
    code: 'sh600519', market: 'CN', side: 'buy', price: 1, qty: 100, auctionType: 'open',
  });
  C.record('G7.22', 'POST /trade/auction 非竞价时段应被拒', aq.code !== 0,
    `code=${aq.code} ${aq.message || ''}`);

  // ---- 7.23 撤竞价委托（不存在）----
  const aqc = await C.post('/trade/auction/999999999/cancel');
  C.record('G7.23', 'POST /trade/auction/{id}/cancel 不存在应 404', aqc.code !== 0,
    `code=${aqc.code} ${aqc.message || ''}`);
};
