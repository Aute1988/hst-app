const BASE = 'http://159.75.129.77:89';

let token = '';
const state = { email: '', password: 'E2e@Test123456' };

function record(id, title, ok, detail = '') {
  console.log(`${ok ? '  PASS  ' : '! FAIL  '} [${id}] ${title}${detail ? ' ⇒ ' + detail : ''}`);
  return ok;
}

async function raw(method, path, { query, body, form, headers } = {}) {
  let url = BASE + path;
  if (query) {
    const qs = new URLSearchParams(
      Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== ''),
    ).toString();
    if (qs) url += (url.includes('?') ? '&' : '?') + qs;
  }
  const h = { ...(headers || {}) };
  if (token) h.Authorization = `Bearer ${token}`;
  let payload;
  if (form) {
    payload = form;
  } else if (body !== undefined) {
    h['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(url, { method, headers: h, body: payload });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* html error page */ }
  return { status: res.status, text, code: json?.code, message: json?.message, data: json?.data };
}

const get = (p, o) => raw('GET', p, o);
const post = (p, body, o = {}) => raw('POST', p, { ...o, body });
const put = (p, body, o = {}) => raw('PUT', p, { ...o, body });
const del = (p, o) => raw('DELETE', p, o);

function setToken(t) { token = t; }

async function createAccount(tag = 'x') {
  const email = `wl${tag}${Date.now()}${Math.random().toString(36).slice(2, 6)}@hst-e2e.test`;
  const password = state.password;

  // 1) 取验证码（测试环境返回 testCode）
  const sc = await post('/auth/send-code', { email, scene: 'register' });
  const verifyCode = sc.data?.testCode ?? sc.data?.code ?? '000000';

  // 2) 取机构码
  const oc = await get('/auth/org-code/pick', { query: { afterId: 0, num: 8 } });
  const codes = oc.data?.list ?? oc.data?.codes ?? oc.data?.orgCodes ?? [];
  const orgCode = Array.isArray(codes) ? codes[0] : codes;

  // 3) 注册（逐个机构码尝试）
  for (const c of Array.isArray(codes) ? codes : [orgCode]) {
    const reg = await post('/auth/register', {
      email, password, orgCode: c, verifyCode, code: verifyCode,
    });
    if (reg.code === 0) break;
    if (reg.code !== 40001 && !/机构码/.test(reg.message || '')) {
      console.log('   register =>', reg.code, reg.message);
      break;
    }
  }

  // 4) 登录
  const lr = await post('/auth/login/password', { email, password });
  if (lr.code === 0) setToken(lr.data?.accessToken ?? lr.data?.token);
  else console.log('   login =>', lr.code, lr.message);
  state.email = email;
  return { email, password, token };
}

async function useAccount(acc) {
  setToken(acc.token);
  state.email = acc.email;
}

module.exports = {
  BASE, state, record, raw, get, post, put, del,
  setToken, createAccount, useAccount,
};
