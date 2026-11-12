/**
 * 阶段 1：认证 —— 注册 / 验证码 / 登录 / 刷新 / 登出 / 找回密码
 *
 * 后端契约（app/api/controller/Auth.php，只读确认）：
 *   register: { email, password, code, org }        ← org 不是 orgCode
 *   send-code: { email, scene: 'login'|'register'|'resetPassword' }，同邮箱 60s 冷却
 *   login/password: { email, password }
 *   login/code: { email, code }
 *   reset-password: { email, code, newPassword }
 *   登录返回 { accessToken, refreshToken, expiresIn, user }
 */
const C = require('./core.cjs');

async function pickOrg(n = 12) {
  const oc = await C.get('/auth/org-code/pick', { query: { afterId: 0, num: n } });
  const raw = oc.data?.list ?? oc.data?.codes ?? oc.data?.orgCodes ?? [];
  return (Array.isArray(raw) ? raw : []).map((x) => (typeof x === 'string' ? x : x.code)).filter(Boolean);
}

/** 注册一个新账号（验证码必须来自该邮箱最近一次 send-code） */
async function regNew(orgs, tag) {
  const email = `${tag}${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}@hst-e2e.test`;
  const sc = await C.post('/auth/send-code', { email, scene: 'register' });
  const code = sc.data?.testCode;
  let reg = null; let org = null;
  for (const o of orgs) {
    reg = await C.post('/auth/register', { email, password: C.state.password, code, org: o });
    if (reg.code === 0) { org = o; break; }
  }
  return { email, code, reg, org, ok: reg?.code === 0 };
}

module.exports = async function phase1() {
  C.setPhase('阶段1 · 认证');
  const orgs = await pickOrg(12);

  // ---- 1.1 机构码列表 ----
  C.record('A1.1', 'GET /auth/org-code/pick 取机构码', orgs.length > 0,
    `count=${orgs.length} 首项=${orgs[0]}`);

  // ---- 1.2 发送验证码 ----
  const email = `p1${Date.now().toString(36)}@hst-e2e.test`;
  const sc = await C.post('/auth/send-code', { email, scene: 'register' });
  const testCode = sc.data?.testCode;
  C.record('A1.2', 'POST /auth/send-code 发验证码', sc.code === 0 && !!sc.data?.sendId,
    `code=${sc.code} sendId=${sc.data?.sendId} expiresIn=${sc.data?.expiresIn} testCode=${testCode}`);

  /**
   * ---- 1.3 重发冷却（独立邮箱，避免覆盖主邮箱验证码）----
   *
   * ⚠️ **后端 B-23**（2026-11-13 实测）：
   * `Auth::sendCode()` 里 **`Cache::set($cacheKey.'_time', ...)` 只在
   * 「SMTP 发送失败」的兜底分支里执行** ⇒
   *   · SMTP **成功**（≈4s 返回）⇒ **不写冷却键** ⇒ 可以无限重发；
   *   · SMTP **超时/失败**（≈60s 返回）⇒ 写了冷却键 ⇒ 后续 60s 被 42900 拦截。
   *
   * ⇒ 断言按「冷却应当生效」写；命中即记为**已知后端缺陷 B-23**。
   */
  const emailCold = `p1c${Date.now().toString(36)}@hst-e2e.test`;
  const sc0 = await C.post('/auth/send-code', { email: emailCold, scene: 'register' });
  const sc2 = await C.post('/auth/send-code', { email: emailCold, scene: 'register' });
  C.record('A1.3', 'POST /auth/send-code 重复发送应触发 60s 冷却', sc2.code !== 0,
    `首次=${sc0.code}(${sc0.ms}ms) 第二次=${sc2.code}(${sc2.ms}ms) ${sc2.message || ''} resendAfter=${sc2.data?.resendAfter}`,
    sc2.code !== 0 ? null : 'B23');

  // ---- 1.4 注册 ----
  let reg = null; let usedOrg = null;
  for (const o of orgs) {
    reg = await C.post('/auth/register', { email, password: C.state.password, code: testCode, org: o });
    if (reg.code === 0) { usedOrg = o; break; }
  }
  C.record('A1.4', 'POST /auth/register 注册', reg?.code === 0,
    `code=${reg?.code} ${reg?.message || ''} org=${usedOrg} data=${JSON.stringify(reg?.data)}`);

  // ---- 1.5 重复注册 ----
  const dup = await C.post('/auth/register', { email, password: C.state.password, code: testCode, org: usedOrg });
  C.record('A1.5', 'POST /auth/register 重复邮箱应被拒', dup.code !== 0, `code=${dup.code} ${dup.message}`);

  // ---- 1.6 密码登录 ----
  const lr = await C.post('/auth/login/password', { email, password: C.state.password });
  const accessToken = lr.data?.accessToken ?? lr.data?.token;
  C.record('A1.6', 'POST /auth/login/password 密码登录', lr.code === 0 && !!accessToken,
    `code=${lr.code} ${lr.message || ''} token=${accessToken ? accessToken.slice(0, 20) + '…' : 'NONE'} refresh=${lr.data?.refreshToken ? 'YES' : 'NO'} expiresIn=${lr.data?.expiresIn}`);
  if (accessToken) C.setToken(accessToken);

  // ---- 1.7 错误密码 ----
  const bad = await C.post('/auth/login/password', { email, password: 'WrongPass@123456' });
  C.record('A1.7', 'POST /auth/login/password 错误密码应被拒', bad.code !== 0, `code=${bad.code} ${bad.message}`);

  // ---- 1.8 带 token 取资料 ----
  const prof = await C.get('/user/profile');
  C.record('A1.8', 'GET /user/profile（需 token）', prof.code === 0,
    `code=${prof.code} ${prof.message || ''} email=${prof.data?.email} userId=${prof.data?.userId ?? prof.data?.id}`);

  // ---- 1.9 无 token ----
  const saved = C.state.token;
  C.setToken('');
  const noAuth = await C.get('/user/profile');
  C.setToken(saved);
  C.record('A1.9', 'GET /user/profile 无 token 应 401', noAuth.code === 40100,
    `code=${noAuth.code} ${noAuth.message}`);

  // ---- 1.10 刷新 token ----
  const rt = lr.data?.refreshToken;
  if (rt) {
    const rf = await C.post('/auth/refresh', { refreshToken: rt });
    const newTok = rf.data?.accessToken ?? rf.data?.token;
    C.record('A1.10', 'POST /auth/refresh 刷新 token', rf.code === 0 && !!newTok,
      `code=${rf.code} ${rf.message || ''} new=${newTok ? newTok.slice(0, 20) + '…' : 'NONE'}`);
    if (newTok) C.setToken(newTok);
  } else {
    C.record('A1.10', 'POST /auth/refresh 刷新 token', false, '登录未返回 refreshToken');
  }

  // ---- 1.11 验证码登录（独立账号，避开 60s 冷却）----
  const acc2 = await regNew(orgs.slice(1), 'p1b');
  C.record('A1.11a', '准备验证码登录账号', acc2.ok, `email=${acc2.email} register=${acc2.reg?.code}`);
  if (acc2.ok) {
    const sc3 = await C.post('/auth/send-code', { email: acc2.email, scene: 'login' });
    const loginCode = sc3.data?.testCode;
    if (loginCode) {
      const lc = await C.post('/auth/login/code', { email: acc2.email, code: loginCode });
      C.record('A1.11', 'POST /auth/login/code 验证码登录', lc.code === 0 && !!(lc.data?.accessToken ?? lc.data?.token),
        `code=${lc.code} ${lc.message || ''}`);
    } else {
      C.record('A1.11', 'POST /auth/login/code 验证码登录', false, `send-code(scene=login): code=${sc3.code} ${sc3.message}`);
    }
  } else {
    C.record('A1.11', 'POST /auth/login/code 验证码登录', false, '前置账号注册失败');
  }

  // ---- 1.12 重置密码（独立账号）----
  const acc3 = await regNew(orgs.slice(2), 'p1d');
  C.record('A1.12a', '准备找回密码账号', acc3.ok, `email=${acc3.email} register=${acc3.reg?.code}`);
  if (acc3.ok) {
    const sc4 = await C.post('/auth/send-code', { email: acc3.email, scene: 'resetPassword' });
    const resetCode = sc4.data?.testCode;
    if (resetCode) {
      const newPwd = 'E2e@NewPass9876';
      const rp = await C.post('/auth/reset-password', { email: acc3.email, code: resetCode, newPassword: newPwd });
      C.record('A1.12', 'POST /auth/reset-password 重置密码', rp.code === 0, `code=${rp.code} ${rp.message || ''}`);
      if (rp.code === 0) {
        const rl = await C.post('/auth/login/password', { email: acc3.email, password: newPwd });
        C.record('A1.13', '重置后用新密码登录', rl.code === 0, `code=${rl.code} ${rl.message || ''}`);
        const oldPw = await C.post('/auth/login/password', { email: acc3.email, password: C.state.password });
        C.record('A1.13b', '旧密码应失效', oldPw.code !== 0, `code=${oldPw.code} ${oldPw.message}`);
      }
    } else {
      C.record('A1.12', 'POST /auth/reset-password 重置密码', false, `send-code(scene=resetPassword): code=${sc4.code} ${sc4.message}`);
    }
  } else {
    C.record('A1.12', 'POST /auth/reset-password 重置密码', false, '前置账号注册失败');
  }

  // ---- 1.14 登出 ----
  const lo = await C.post('/auth/logout');
  C.record('A1.14', 'POST /auth/logout 登出', lo.code === 0, `code=${lo.code} ${lo.message || ''}`);
  const after = await C.get('/user/profile');
  C.record('A1.15', '登出后 token 应失效', after.code !== 0, `code=${after.code} ${after.message}`);

  // ---- 1.16 重新登录（后续阶段用）----
  const rl2 = await C.post('/auth/login/password', { email, password: C.state.password });
  if (rl2.code === 0) C.setToken(rl2.data?.accessToken ?? rl2.data?.token);
  C.record('A1.16', '重新登录恢复会话', rl2.code === 0, `code=${rl2.code} ${rl2.message || ''}`);

  C.state.email = email;
  return { email, password: C.state.password, uid: C.state.uid };
};
