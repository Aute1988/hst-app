/**
 * 持久测试会话 —— 账号信息存本地文件，各阶段可独立运行
 */
const fs = require('fs');
const path = require('path');
const C = require('./core.cjs');

const FILE = path.join(__dirname, 'session.json');

function load() {
  try {
    return JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch {
    return null;
  }
}

function save(s) {
  fs.writeFileSync(FILE, JSON.stringify(s, null, 2), 'utf8');
}

/** 注册一个新账号，返回 { email, password } */
async function registerNew() {
  const oc = await C.get('/auth/org-code/pick', { query: { afterId: 0, num: 12 } });
  const raw = oc.data?.list ?? [];
  const codes = (Array.isArray(raw) ? raw : []).map((x) => (typeof x === 'string' ? x : x.code)).filter(Boolean);
  const email = `e2e${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}@hst-e2e.test`;
  const sc = await C.post('/auth/send-code', { email, scene: 'register' });
  const code = sc.data?.testCode;
  let reg = null;
  for (const o of codes) {
    reg = await C.post('/auth/register', { email, password: C.state.password, code, org: o });
    if (reg.code === 0) break;
  }
  if (reg?.code !== 0) throw new Error(`注册失败: ${reg?.code} ${reg?.message}`);
  return { email, password: C.state.password, createdAt: new Date().toISOString() };
}

/** 已有账号则直接登录，没有就注册；返回 true 表示会话就绪 */
async function ensure() {
  let s = load();
  if (!s || !s.email) {
    s = await registerNew();
    save(s);
  }

  let lr = await C.post('/auth/login/password', { email: s.email, password: s.password });
  if (lr.code !== 0) {
    // 密码可能已被改 → 重新注册
    s = await registerNew();
    save(s);
    lr = await C.post('/auth/login/password', { email: s.email, password: s.password });
    if (lr.code !== 0) throw new Error(`登录失败: ${lr?.code} ${lr?.message}`);
  }

  C.setToken(lr.data?.accessToken ?? lr.data?.token);
  C.state.email = s.email;
  C.state.password = s.password;

  // 真实 uid 从 profile 取（登录/注册响应里没有稳定的 userId 字段）
  const p = await C.get('/user/profile');
  C.state.uid = p.data?.userId ?? p.data?.uid ?? 0;
  if (!C.state.uid) {
    const S = require('./seed.cjs');
    const r = S.sqlOne(`SELECT id FROM part_user WHERE email='${s.email}' LIMIT 1`);
    C.state.uid = Number(r || 0);
  }
  s.uid = C.state.uid;
  save(s);
  return true;
}

/** 清掉本地会话（下次重新注册） */
function reset() {
  try { fs.unlinkSync(FILE); } catch { /* ignore */ }
}

module.exports = { ensure, load, save, reset, registerNew, FILE };
