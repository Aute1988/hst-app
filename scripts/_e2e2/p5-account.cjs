/**
 * 阶段 5：开户 / 实名 / 银行卡 / 风测 / 交易权限 / USDT地址
 *
 * ⛔ 不改后端代码。数据准备手段：
 *   - SQL：仅 INSERT（灌测试单据 / 消息）
 *   - 临时 PHP 辅助脚本（放 /tmp）：调用后端**已有**服务类
 *     `SmrzAuditService::handle()` 模拟后台「实名审核通过」
 */
const C = require('./core.cjs');
const S = require('./seed.cjs');
const { php } = require('./php.cjs');

const IDENTITY = {
  accountType: 'cn',
  realName: '张三',
  idCard: '110101199001011234',
  idFrontImageId: '1',
  idBackImageId: '1',
};

module.exports = async function phase5() {
  C.setPhase('阶段5 · 开户/实名/银行卡/风测/权限');
  const u = C.state.uid;
  C.info('当前用户', `uid=${u}`);

  // ---- 5.1 开户状态（初始）----
  const st = await C.get('/account/status');
  C.record('E5.1', 'GET /account/status 开户状态', st.code === 0 && st.data?.opened === false,
    `code=${st.code} opened=${st.data?.opened} openStep=${st.data?.openStep} auditStatus=${st.data?.auditStatus} tradePerms=${JSON.stringify(st.data?.tradePerms)}`);

  // ---- 5.2 参数校验：非法 accountType ----
  const badType = await C.post('/account/identity', { ...IDENTITY, accountType: 'comprehensive' });
  C.record('E5.2', 'POST /account/identity accountType 非法应被拒', badType.code !== 0,
    `code=${badType.code} ${badType.message || ''}`);

  // ---- 5.3 参数校验：缺 realName ----
  const noName = await C.post('/account/identity', { ...IDENTITY, realName: '' });
  C.record('E5.3', 'POST /account/identity 缺 realName 应被拒', noName.code !== 0,
    `code=${noName.code} ${noName.message || ''}`);

  // ---- 5.4 参数校验：缺证件正反面 ----
  const noImg = await C.post('/account/identity', { ...IDENTITY, idFrontImageId: '' });
  C.record('E5.4', 'POST /account/identity 缺证件图片应被拒', noImg.code !== 0,
    `code=${noImg.code} ${noImg.message || ''}`);

  // ---- 5.5 正常提交实名 ----
  const idn = await C.post('/account/identity', IDENTITY);
  C.record('E5.5', 'POST /account/identity 提交实名', idn.code === 0 && idn.data?.auditStatus === 'pending',
    `code=${idn.code} ${idn.message || ''} ${JSON.stringify(idn.data ?? null).slice(0, 260)}`);

  // ---- 5.6 审核中重复提交应被拒 ----
  const idn2 = await C.post('/account/identity', IDENTITY);
  C.record('E5.6', 'POST /account/identity 审核中重复提交应被拒', idn2.code !== 0,
    `code=${idn2.code} ${idn2.message || ''}`);

  // ---- 5.7 审核中状态 ----
  const st2 = await C.get('/account/status');
  C.record('E5.7', '实名后 auditStatus=pending', st2.data?.auditStatus === 'pending' && st2.data?.identitySubmitted === true,
    `auditStatus=${st2.data?.auditStatus} code=${st2.data?.auditStatusCode} submitted=${st2.data?.identitySubmitted} realName=${st2.data?.realName}`);

  // ---- 5.8 门禁：审核中绑卡应被拒 ----
  const gateBind = await C.post('/account/bank-cards', {
    holder: '张三', bank: '中国银行', branch: '北京分行', cardNo: '6217000012345678',
  });
  C.record('E5.8', '⚠️ 审核中绑卡被门禁拦截（预期行为）', gateBind.code !== 0,
    `code=${gateBind.code} ${gateBind.message || ''}`);

  // ---- 5.9 门禁：审核中风测应被拒 ----
  const gateRa = await C.post('/account/risk-assessment', { answers: ['b', 'c', 'a'], fundPassword: '123456' });
  C.record('E5.9', '⚠️ 审核中风测被门禁拦截（预期行为）', gateRa.code !== 0,
    `code=${gateRa.code} ${gateRa.message || ''}`);

  // ---- 5.10 模拟后台审核通过（调用后端已有服务，不改代码）----
  const appr = php('smrz_approve', String(u));
  C.record('E5.10', '模拟后台实名审核通过', appr.ok === true, JSON.stringify(appr));

  // ---- 5.11 审核后状态 ----
  const st3 = await C.get('/account/status');
  C.record('E5.11', '审核后 auditStatus=approved', st3.data?.auditStatus === 'approved',
    `auditStatus=${st3.data?.auditStatus} openStep=${st3.data?.openStep} accountNo=${st3.data?.accountNo}`);

  // ---- 5.12 绑卡：持卡人不符应被拒 ----
  const badHolder = await C.post('/account/bank-cards', {
    holder: '李四', bank: '中国银行', branch: '北京分行', cardNo: '6217000012345678',
  });
  C.record('E5.12', '绑卡持卡人与实名不符应被拒', badHolder.code !== 0, `code=${badHolder.code} ${badHolder.message || ''}`);

  // ---- 5.13 绑卡：卡号非法应被拒 ----
  const badCard = await C.post('/account/bank-cards', {
    holder: '张三', bank: '中国银行', branch: '北京分行', cardNo: '123',
  });
  C.record('E5.13', '绑卡卡号非法应被拒', badCard.code !== 0, `code=${badCard.code} ${badCard.message || ''}`);

  // ---- 5.14 正常绑卡 ----
  const bc = await C.post('/account/bank-cards', {
    holder: '张三', bank: '中国银行', branch: '北京分行', cardNo: '6217000012345678',
  });
  C.record('E5.14', 'POST /account/bank-cards 绑卡', bc.code === 0 && !!bc.data?.card,
    `code=${bc.code} ${bc.message || ''} ${JSON.stringify(bc.data ?? null).slice(0, 300)}`);
  const cardId = bc.data?.card?.id;

  // ---- 5.15 重复绑卡应被拒 ----
  const dupCard = await C.post('/account/bank-cards', {
    holder: '张三', bank: '中国银行', branch: '北京分行', cardNo: '6217000012345678',
  });
  C.record('E5.15', '重复绑卡应被拒', dupCard.code !== 0, `code=${dupCard.code} ${dupCard.message || ''}`);

  // ---- 5.16 绑第二张卡 + 设默认 + 删除 ----
  const bc2 = await C.post('/account/bank-cards', {
    holder: '张三', bank: '招商银行', branch: '上海分行', cardNo: '6217000098765432',
  });
  C.record('E5.16', '绑第二张卡', bc2.code === 0, `code=${bc2.code} ${bc2.message || ''}`);
  const card2 = bc2.data?.card?.id;
  if (card2) {
    const df = await C.put(`/account/bank-cards/${encodeURIComponent(String(card2))}/default`);
    C.record('E5.17', 'PUT /account/bank-cards/{id}/default 设默认', df.code === 0, `code=${df.code} ${df.message || ''}`);
    const del = await C.del(`/account/bank-cards/${encodeURIComponent(String(card2))}`);
    C.record('E5.18', 'DEL /account/bank-cards/{id} 解绑', del.code === 0, `code=${del.code} ${del.message || ''}`);
  }

  // ---- 5.19 卡列表 ----
  const bl = await C.get('/account/bank-cards');
  const cardList = bl.data?.list ?? (Array.isArray(bl.data) ? bl.data : []);
  C.record('E5.19', 'GET /account/bank-cards 卡列表', bl.code === 0 && cardList.length >= 1,
    `code=${bl.code} count=${cardList.length} ${JSON.stringify(cardList[0] ?? null).slice(0, 260)}`);

  // ---- 5.20 风测参数校验：answers 不足 3 题 ----
  const badRa = await C.post('/account/risk-assessment', { answers: ['b'], fundPassword: '123456' });
  C.record('E5.20', '风测题目不足应被拒', badRa.code !== 0, `code=${badRa.code} ${badRa.message || ''}`);

  // ---- 5.21 风测参数校验：资金密码非 6 位 ----
  const badFp = await C.post('/account/risk-assessment', { answers: ['b', 'c', 'a'], fundPassword: '12' });
  C.record('E5.21', '资金密码非 6 位应被拒', badFp.code !== 0, `code=${badFp.code} ${badFp.message || ''}`);

  // ---- 5.22 正常风测（完成开户）----
  const ra = await C.post('/account/risk-assessment', { answers: ['b', 'c', 'a'], fundPassword: '123456' });
  C.record('E5.22', 'POST /account/risk-assessment 完成风测并开户', ra.code === 0 && ra.data?.opened === true,
    `code=${ra.code} ${ra.message || ''} ${JSON.stringify(ra.data ?? null).slice(0, 320)}`);

  // ---- 5.23 开户后状态 ----
  const st4 = await C.get('/account/status');
  C.record('E5.23', '开户后 opened=true / openStep=3', st4.data?.opened === true && st4.data?.openStep === 3,
    `opened=${st4.data?.opened} openStep=${st4.data?.openStep} accountNo=${st4.data?.accountNo} hasFundPassword=${st4.data?.hasFundPassword}`);

  // ---- 5.24 已开户重复风测应被拒 ----
  const ra2 = await C.post('/account/risk-assessment', { answers: ['b', 'c', 'a'], fundPassword: '654321' });
  C.record('E5.24', '已开户重复风测应被拒', ra2.code !== 0, `code=${ra2.code} ${ra2.message || ''}`);

  // ---- 5.25 资金密码验证 ----
  const fp = await C.post('/account/fund-password/verify', { password: '123456' });
  C.record('E5.25', 'POST /account/fund-password/verify 正确资金密码', fp.code === 0 && fp.data?.valid === true,
    `code=${fp.code} ${fp.message || ''} ${JSON.stringify(fp.data ?? null).slice(0, 160)}`);
  const fpb = await C.post('/account/fund-password/verify', { password: '999999' });
  C.record('E5.26', '错误资金密码应被拒', fpb.code !== 0, `code=${fpb.code} ${fpb.message || ''}`);

  // ---- 5.27 修改资金密码 ----
  const fpw = await C.put('/account/fund-password', { oldPassword: '123456', newPassword: '654321' });
  C.record('E5.27', 'PUT /account/fund-password 修改资金密码', fpw.code === 0, `code=${fpw.code} ${fpw.message || ''}`);
  const fpw2 = await C.put('/account/fund-password', { oldPassword: '654321', newPassword: '123456' });
  C.record('E5.28', '改回原资金密码', fpw2.code === 0, `code=${fpw2.code} ${fpw2.message || ''}`);

  // ---- 5.29 交易权限列表 ----
  const tp = await C.get('/account/trade-permissions');
  C.record('E5.29', 'GET /account/trade-permissions 交易权限', tp.code === 0,
    `code=${tp.code} ${tp.message || ''} ${JSON.stringify(tp.data ?? null).slice(0, 460)}`);

  // ---- 5.30 门槛查询 ----
  for (const m of ['CN', 'HK', 'US']) {
    const th = await C.get(`/account/trade-permissions/${encodeURIComponent(m)}/threshold`);
    C.record(`E5.30.${m}`, `GET /account/trade-permissions/${m}/threshold 门槛`, th.code === 0,
      `code=${th.code} ${th.message || ''} ${JSON.stringify(th.data ?? null).slice(0, 240)}`);
  }

  // ---- 5.31 申请交易权限（净入金不足 ⇒ 应被拒）----
  const ap = await C.post('/account/trade-permissions/apply', { market: 'HK' });
  C.record('E5.31', 'POST /account/trade-permissions/apply 净入金不足应被拒', ap.code !== 0,
    `code=${ap.code} ${ap.message || ''}`);

  // ---- 5.32 撤销申请（无申请 ⇒ 应报错）----
  const cn = await C.post('/account/trade-permissions/CN/cancel');
  C.record('E5.32', 'POST /account/trade-permissions/{market}/cancel 无申请应报错', cn.code !== 0,
    `code=${cn.code} ${cn.message || ''}`);

  // ---- 5.33 USDT 地址 ----
  const ua = await C.get('/account/usdt-addresses');
  C.record('E5.33', 'GET /account/usdt-addresses', ua.code === 0,
    `code=${ua.code} ${ua.message || ''} ${JSON.stringify(ua.data ?? null).slice(0, 220)}`);

  const badNet = await C.post('/account/usdt-addresses', { net: 'XXX', addr: 'TEMUbiqx5CKSZgov3AHQXemt18FNVcjry6' });
  C.record('E5.34', 'USDT 网络非法应被拒', badNet.code !== 0, `code=${badNet.code} ${badNet.message || ''}`);

  const un = await C.post('/account/usdt-addresses', {
    net: 'TRC20', addr: 'TEMUbiqx5CKSZgov3AHQXemt18FNVcjry6', remark: 'E2E',
  });
  C.record('E5.35', 'POST /account/usdt-addresses 新增地址', un.code === 0 && !!un.data?.addr,
    `code=${un.code} ${un.message || ''} ${JSON.stringify(un.data ?? null).slice(0, 220)}`);
  const addrId = un.data?.addr?.id;
  if (addrId) {
    const adf = await C.put(`/account/usdt-addresses/${encodeURIComponent(String(addrId))}/default`);
    C.record('E5.36', 'PUT /account/usdt-addresses/{id}/default', adf.code === 0, `code=${adf.code} ${adf.message || ''}`);
    const adel = await C.del(`/account/usdt-addresses/${encodeURIComponent(String(addrId))}`);
    C.record('E5.37', 'DEL /account/usdt-addresses/{id}', adel.code === 0, `code=${adel.code} ${adel.message || ''}`);
  }

  // ---- 5.38 修改登录密码 ----
  const pw = await C.put('/account/password', { oldPassword: C.state.password, newPassword: 'E2e@TmpPass4321' });
  C.record('E5.38', 'PUT /account/password 修改登录密码', pw.code === 0, `code=${pw.code} ${pw.message || ''}`);
  if (pw.code === 0) {
    const back = await C.put('/account/password', { oldPassword: 'E2e@TmpPass4321', newPassword: C.state.password });
    C.record('E5.39', '改回原登录密码', back.code === 0, `code=${back.code} ${back.message || ''}`);
  }

  // ---- 5.40 资金密码重置（参数校验分支）----
  const fr = await C.post('/account/fund-password/reset', {});
  C.record('E5.40', 'POST /account/fund-password/reset 参数校验', fr.code !== 0, `code=${fr.code} ${fr.message || ''}`);
};
