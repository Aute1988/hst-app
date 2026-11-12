/**
 * 阶段 9：两融（融资融券）+ 服务配置
 * ⛔ 不改后端代码
 */
const C = require('./core.cjs');
const S = require('./seed.cjs');

module.exports = async function phase9() {
  C.setPhase('阶段9 · 两融/服务配置');
  const u = C.state.uid;

  // ---- 9.1 两融账户总览 ----
  const acc = await C.get('/margin/account');
  C.record('I9.1', 'GET /margin/account 两融账户', acc.code === 0,
    `code=${acc.code} ${acc.message || ''} ${JSON.stringify(acc.data ?? null).slice(0, 420)}`);

  // ---- 9.2 融资申请（参数校验）----
  const badType = await C.post('/margin/apply', { type: 'xx', code: 'sh600519', market: 'CN', amount: 10000, leverage: 2 });
  C.record('I9.2', 'POST /margin/apply 非法 type 应被拒', badType.code !== 0, `code=${badType.code} ${badType.message || ''}`);
  const badMkt = await C.post('/margin/apply', { type: 'margin', code: 'hk00700', market: 'HK', amount: 10000, leverage: 2 });
  C.record('I9.3', 'POST /margin/apply 非 A 股应被拒', badMkt.code !== 0, `code=${badMkt.code} ${badMkt.message || ''}`);
  const badLev = await C.post('/margin/apply', { type: 'margin', code: 'sh600519', market: 'CN', amount: 10000, leverage: 9 });
  C.record('I9.4', 'POST /margin/apply 杠杆超限应被拒', badLev.code !== 0, `code=${badLev.code} ${badLev.message || ''}`);
  const badAmt = await C.post('/margin/apply', { type: 'margin', code: 'sh600519', market: 'CN', amount: 0, leverage: 2 });
  C.record('I9.5', 'POST /margin/apply 金额非法应被拒', badAmt.code !== 0, `code=${badAmt.code} ${badAmt.message || ''}`);

  // ---- 9.6 正常申请融资 ----
  const ap = await C.post('/margin/apply', {
    type: 'margin', code: 'sh600519', name: '贵州茅台', market: 'CN', amount: 10000, leverage: 2,
  });
  C.record('I9.6', 'POST /margin/apply 融资申请', ap.code === 0 || ap.code === 40001,
    `code=${ap.code} ${ap.message || ''} ${JSON.stringify(ap.data ?? null).slice(0, 300)}`);

  // ---- 9.7 融券申请 ----
  const ap2 = await C.post('/margin/apply', {
    type: 'short', code: 'sh600519', name: '贵州茅台', market: 'CN', amount: 100, leverage: 1,
  });
  C.record('I9.7', 'POST /margin/apply 融券申请', ap2.code === 0 || ap2.code === 40001,
    `code=${ap2.code} ${ap2.message || ''}`);

  // ---- 9.8 申请列表 ----
  const aps = await C.get('/margin/applies');
  C.record('I9.8', 'GET /margin/applies 申请列表', aps.code === 0,
    `code=${aps.code} count=${aps.data?.list?.length} ${JSON.stringify((aps.data?.list ?? [])[0] ?? null).slice(0, 320)}`);

  // ---- 9.9 合同列表 ----
  const cts = await C.get('/margin/contracts');
  C.record('I9.9', 'GET /margin/contracts 合同列表', cts.code === 0,
    `code=${cts.code} count=${cts.data?.list?.length} ${JSON.stringify((cts.data?.list ?? [])[0] ?? null).slice(0, 300)}`);

  // ---- 9.10 合同详情（不存在的 id）----
  const ct = await C.get('/margin/contracts/999999');
  C.record('I9.10', 'GET /margin/contracts/{id} 不存在应 404', ct.code !== 0, `code=${ct.code} ${ct.message || ''}`);

  // ---- 9.11 合同还款（不存在的 id）----
  const rp = await C.post('/margin/contracts/999999/repay');
  C.record('I9.11', 'POST /margin/contracts/{id}/repay 不存在应报错', rp.code !== 0, `code=${rp.code} ${rp.message || ''}`);

  // ---- 9.12 合同归还券 ----
  const rt = await C.post('/margin/contracts/999999/return');
  C.record('I9.12', 'POST /margin/contracts/{id}/return 不存在应报错', rt.code !== 0, `code=${rt.code} ${rt.message || ''}`);

  // ---- 9.13 平仓记录 ----
  const lq = await C.get('/margin/liquidations');
  C.record('I9.13', 'GET /margin/liquidations 平仓记录', lq.code === 0,
    `code=${lq.code} count=${lq.data?.list?.length}`);

  // ---- 9.14 服务配置 ----
  for (const [id, path] of [
    ['I9.14', '/config/fee-rates'],
    ['I9.15', '/config/margin-rules'],
    ['I9.16', '/config/margin-targets'],
    ['I9.17', '/config/short-pool'],
  ]) {
    const r = await C.get(path);
    C.record(id, `GET ${path} 配置`, r.code === 0,
      `code=${r.code} ${r.message || ''} ${JSON.stringify(r.data ?? null).slice(0, 300)}`);
  }
};
