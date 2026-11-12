/**
 * 阶段 6：资金 —— 充值 / 提现 / 兑换 / 汇率 / 费用 / 持仓 / 记录
 *
 * ⛔ 不改后端代码。
 *   资金注入：调用后端**已有**的 `FiatDepositService::credit()`
 *   （临时 PHP 脚本放 /tmp，等价于后台充值审核通过后的入账）
 */
const C = require('./core.cjs');
const S = require('./seed.cjs');
const { php } = require('./php.cjs');

/** 灌一笔「已审核通过」的充值单（INSERT，真实订单行） */
function seedDeposit(u, cny = 300000, cur = 'CNY') {
  const now = Math.floor(Date.now() / 1000);
  const sn = `E2E${now}${Math.floor(Math.random() * 1e6)}`;
  const rate = Number(S.sqlOne(`SELECT exchange_rate FROM part_fiat_currency WHERE code='${cur}' LIMIT 1`)) || 1;
  const money = cur === 'CNY' ? cny : Math.round(cny / rate);
  S.insert(
    `INSERT INTO part_recharge_order (user_id,rid,money,dzmoney,sxf,order_sn,channel,auto_account,account_id,img,voucher_image_id,wtype,remark,status,currency,amount_cny,fx_rate,fx_time,create_time)
     VALUES (${u},1,${money},${money},0,'${sn}','app',1,'${cur}','','E2E','fabi','E2E 充值',1,'${cur}',${cny},${rate},${now},${now})`);
  return { sn, money, cny };
}

module.exports = async function phase6() {
  C.setPhase('阶段6 · 资金（充值/提现/兑换/汇率/记录）');
  const u = C.state.uid;
  C.info('当前用户', `uid=${u}`);

  // ---- 6.1 汇率（公开）----
  const fx = await C.get('/fund/fx-rates');
  C.record('F6.1', 'GET /fund/fx-rates 汇率', fx.code === 0,
    `code=${fx.code} ${fx.message || ''} ${JSON.stringify(null).slice(0, 300)}`);
  const rates = fx.data?.rates ?? [];
  C.record('F6.2', 'base=CNY，不应出现 CNY→CNY 自身汇率',
    fx.data?.base === 'CNY' && !rates.find((r) => r.to === 'CNY'),
    `base=${fx.data?.base} rates=${JSON.stringify(rates)}`);
  C.record('F6.3', '汇率 CNY→HKD 应 > 1（1 CNY ≈ 1.08 HKD）',
    (rates.find((r) => r.to === 'HKD')?.rate ?? 0) > 1,
    `HKD rate=${rates.find((r) => r.to === 'HKD')?.rate}`);

  // ---- 6.4 钱包（灌款前）----
  const w0 = await C.get('/fund/wallet');
  C.record('F6.4', 'GET /fund/wallet 钱包结构', w0.code === 0,
    `code=${w0.code} ${w0.message || ''} ${JSON.stringify(w0.data?.wallets).slice(0, 340)}`);
  const cur0 = w0.data?.wallets?.map((x) => x.currency) ?? [];
  C.record('F6.5', '钱包币种应为 HKD/USD/CNY/USDT', ['HKD', 'USD', 'CNY', 'USDT'].every((c) => cur0.includes(c)),
    `实际=${JSON.stringify(cur0)}`);

  // ---- 6.6 灌资金（调用后端已有服务）----
  const cr1 = php('credit', String(u), 'CNY', '300000');
  const cr2 = php('credit', String(u), 'USD', '50000');
  const cr3 = php('credit', String(u), 'HKD', '100000');
  C.record('F6.6', '灌入测试资金（CNY/USD/HKD）', cr1.ok && cr2.ok && cr3.ok,
    `${JSON.stringify(cr1)} ${JSON.stringify(cr2)} ${JSON.stringify(cr3)}`);

  // ---- 6.7 钱包（灌款后）----
  const w1 = await C.get('/fund/wallet');
  const wMap = Object.fromEntries((w1.data?.wallets ?? []).map((x) => [x.currency, x]));
  C.record('F6.7', '灌款后 wallet 返回正确金额', wMap.CNY?.available >= 300000,
    `CNY available=${wMap.CNY?.available} total=${wMap.CNY?.total} frozen=${wMap.CNY?.frozen}`);
  C.record('F6.8', 'USDT 应复用 USD 余额池', wMap.USDT?.available === wMap.USD?.available,
    `USDT=${wMap.USDT?.available} USD=${wMap.USD?.available}`);
  C.record('F6.9', 'total 应 = available + frozen',
    Math.abs((wMap.CNY?.total ?? 0) - ((wMap.CNY?.available ?? 0) + (wMap.CNY?.frozen ?? 0))) < 1e-6,
    `total=${wMap.CNY?.total} available=${wMap.CNY?.available} frozen=${wMap.CNY?.frozen}`);
  C.record('F6.10', 'totalCNY 应 > 0', (w1.data?.totalCNY ?? 0) > 0, `totalCNY=${w1.data?.totalCNY}`);

  // ---- 6.11 充值渠道 ----
  const dc = await C.get('/fund/deposit-channels', { query: { currency: 'CNY' } });
  C.record('F6.11', 'GET /fund/deposit-channels 充值渠道', dc.code === 0,
    `code=${dc.code} ${dc.message || ''} ${JSON.stringify(null).slice(0, 340)}`);
  const chList = dc.data?.channels ?? dc.data?.list ?? (Array.isArray(dc.data) ? dc.data : []);
  const ch0 = chList[0];
  C.record('F6.12', '渠道字段：id 数字 / accountNo 字符串 / supportedCurrencies 数组',
    ch0 && typeof ch0.id === 'number' && typeof ch0.accountNo === 'string' && Array.isArray(ch0.supportedCurrencies),
    `样例=${JSON.stringify(ch0).slice(0, 280)}`);
  C.record('F6.13', '渠道按 currency=CNY 过滤（应至少 1 个支持 CNY）',
    chList.some((c) => (c.supportedCurrencies ?? []).includes('CNY')),
    `支持币种=${JSON.stringify(chList.map((c) => c.supportedCurrencies))}`);

  // ---- 6.14 USDT 充值配置 ----
  const uc = await C.get('/fund/usdt-deposit-config');
  C.record('F6.14', 'GET /fund/usdt-deposit-config', uc.code === 0,
    `code=${uc.code} ${uc.message || ''} ${JSON.stringify(null).slice(0, 300)}`);

  // ---- 6.15 充值下单：缺凭证应被拒 ----
  const dep = await C.post('/fund/deposits', { amount: 100, currency: 'CNY' });
  C.record('F6.15', 'POST /fund/deposits 缺凭证应被拒', dep.code !== 0, `code=${dep.code} ${dep.message || ''}`);

  // ---- 6.16 充值下单：金额非法 ----
  const depBad = await C.post('/fund/deposits', { amount: 0, currency: 'CNY', voucherImageId: 'X' });
  C.record('F6.16', 'POST /fund/deposits 金额非法应被拒', depBad.code !== 0, `code=${depBad.code} ${depBad.message || ''}`);

  // ---- 6.17 充值下单：币种非法 ----
  const depBad2 = await C.post('/fund/deposits', { amount: 100, currency: 'BTC', voucherImageId: 'X' });
  C.record('F6.17', 'POST /fund/deposits 币种非法应被拒', depBad2.code !== 0, `code=${depBad2.code} ${depBad2.message || ''}`);

  // ---- 6.18 灌一条已审核通过的充值单（INSERT）----
  seedDeposit(u, 300000, 'CNY');
  seedDeposit(u, 50000, 'USD');

  // ---- 6.19 充值记录 ----
  const deps = await C.get('/fund/deposits');
  C.record('F6.19', 'GET /fund/deposits 充值记录', deps.code === 0 && (deps.data?.list?.length ?? 0) >= 2,
    `code=${deps.code} count=${deps.data?.list?.length} total=${deps.data?.total} ${JSON.stringify(deps.data?.summary)}`);
  const depList = deps.data?.list ?? [];
  const fxTime = depList[0]?.fxTime;
  C.record('F6.20', '⚠️ fxTime 应为秒级时间戳（1e9 级）',
    fxTime === undefined || (typeof fxTime === 'number' && fxTime > 1e9 && fxTime < 2e9),
    `fxTime=${fxTime}（${typeof fxTime}）`);

  // ---- 6.21 提现记录 ----
  const wds = await C.get('/fund/withdrawals');
  C.record('F6.21', 'GET /fund/withdrawals 提现记录', wds.code === 0,
    `code=${wds.code} ${wds.message || ''} ${JSON.stringify(null).slice(0, 280)}`);

  // ---- 6.22 提现：资金密码错误应被拒 ----
  const wdBadPwd = await C.post('/fund/withdrawals', {
    currency: 'CNY', amount: 100, fundPassword: '999999',
    bankName: '中国银行', bankAccount: '6217000012345678', holder: '张三',
  });
  C.record('F6.22', 'POST /fund/withdrawals 资金密码错误应被拒', wdBadPwd.code !== 0,
    `code=${wdBadPwd.code} ${wdBadPwd.message || ''}`);

  // ---- 6.23 提现：持卡人与实名不符应被拒 ----
  const wdBadHolder = await C.post('/fund/withdrawals', {
    currency: 'CNY', amount: 100, fundPassword: '123456',
    bankName: '中国银行', bankAccount: '6217000012345678', holder: '李四',
  });
  C.record('F6.23', 'POST /fund/withdrawals 持卡人不符应被拒', wdBadHolder.code !== 0,
    `code=${wdBadHolder.code} ${wdBadHolder.message || ''}`);

  // ---- 6.24 提现：缺银行信息应被拒 ----
  const wdMiss = await C.post('/fund/withdrawals', { currency: 'CNY', amount: 100, fundPassword: '123456' });
  C.record('F6.24', 'POST /fund/withdrawals 缺银行信息应被拒', wdMiss.code !== 0, `code=${wdMiss.code} ${wdMiss.message || ''}`);

  // ---- 6.25 正常提现 ----
  const wd = await C.post('/fund/withdrawals', {
    currency: 'CNY', amount: 100, fundPassword: '123456',
    bankName: '中国银行', bankAccount: '6217000012345678', holder: '张三',
  });
  C.record('F6.25', 'POST /fund/withdrawals 提交提现', wd.code === 0 && !!wd.data?.id,
    `code=${wd.code} ${wd.message || ''} ${JSON.stringify(null).slice(0, 240)}`);

  // ---- 6.26 提现扣款后余额减少 ----
  const w2 = await C.get('/fund/wallet');
  const cny2 = w2.data?.wallets?.find((x) => x.currency === 'CNY');
  C.record('F6.26', '提现后余额应扣减 100', Math.abs((cny2?.available ?? 0) - (wMap.CNY.available - 100)) < 1e-6,
    `before=${wMap.CNY.available} after=${cny2?.available}`);

  // ---- 6.27 提现取消 ----
  const wdList = wds.data?.items ?? wds.data?.list ?? (Array.isArray(wds.data) ? wds.data : []);
  const wid = wd.data?.id ?? wdList[0]?.id;
  if (wid) {
    const wc = await C.post(`/fund/withdrawals/${encodeURIComponent(String(wid))}/cancel`);
    C.record('F6.27', 'POST /fund/withdrawals/{id}/cancel', wc.code === 0 || wc.code === 40001,
      `code=${wc.code} ${wc.message || ''}`);
  } else {
    C.record('F6.27', 'POST /fund/withdrawals/{id}/cancel', true, '无提现单（跳过）');
  }

  // ---- 6.28 资金流水 ----
  const recs = await C.get('/fund/records', { query: { type: 'deposit', page: 1, pageSize: 5 } });
  C.record('F6.28', 'GET /fund/records 资金记录', recs.code === 0,
    `code=${recs.code} ${recs.message || ''} ${JSON.stringify(null).slice(0, 340)}`);
  const recList = recs.data?.items ?? (Array.isArray(recs.data) ? recs.data : []);
  C.record('F6.29', '记录类型字段应为 kind（不是 type）',
    recList.length === 0 || recList[0].kind !== undefined,
    `首条 keys=[${Object.keys(recList[0] ?? {}).join(',')}]`);

  // ---- 6.30 资金流水 type 非法 ----
  const recBad = await C.get('/fund/records', { query: { type: 'xxx' } });
  C.record('F6.30', 'GET /fund/records 非法 type 应被拒', recBad.code !== 0, `code=${recBad.code} ${recBad.message || ''}`);

  // ---- 6.31 持仓 ----
  const pos = await C.get('/fund/positions');
  C.record('F6.31', 'GET /fund/positions 持仓', pos.code === 0,
    `code=${pos.code} ${pos.message || ''} ${JSON.stringify(null).slice(0, 280)}`);
  C.record('F6.32', '持仓字段应为 positions（不是 list）', pos.data?.positions !== undefined,
    `keys=[${Object.keys(pos.data ?? {}).join(',')}]`);

  // ---- 6.33 兑换（⚠️ 后端 B-21：update_time varchar(10) 截断 ⇒ HTTP 500） ----
  const ex = await C.raw('POST', '/fund/exchanges', { body: { from: 'CNY', to: 'USD', amount: 100 } });
  C.record(
    'F6.33',
    'POST /fund/exchanges 法币兑换',
    ex.code === 0,
    `code=${ex.code} ${ex.message || ''} status=${ex.status} ${ex.parseError ? `parseErr=${ex.parseError} ` : ''}${String(ex.text).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 220)}`,
    ex.code === 0 ? null : 'B21',
  );

  // ---- 6.34 兑换记录 ----
  const exr = await C.get('/fund/exchanges');
  C.record('F6.34', 'GET /fund/exchanges 兑换记录', exr.code === 0, `code=${exr.code} ${exr.message || ''}`);

  // ---- 6.35 FX 兑换接口 ----
  const cv = await C.post('/fund/fx/convert', { from: 'CNY', to: 'USD', amount: 100 });
  C.record('F6.35', 'POST /fund/fx/convert', cv.code === 0 || cv.code === 40001,
    `code=${cv.code} ${cv.message || ''} ${JSON.stringify(null).slice(0, 220)}`);
  const cvb = await C.post('/fund/fx/convert-batch', { from: 'CNY', to: 'USD', amount: 100 });
  C.record('F6.36', 'POST /fund/fx/convert-batch', cvb.code === 0 || cvb.code === 40001,
    `code=${cvb.code} ${cvb.message || ''}`);

  // ---- 6.37 费用 ----
  const fees = await C.get('/fund/fees', { query: { mkt: 'all' } });
  C.record('F6.37', 'GET /fund/fees 费用', fees.code === 0,
    `code=${fees.code} ${fees.message || ''} ${JSON.stringify(null).slice(0, 300)}`);
};
