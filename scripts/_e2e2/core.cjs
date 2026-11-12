/**
 * E2E 测试核心 —— 全部走真实后端，无任何 mock
 */
const BASE = 'http://159.75.129.77:89';
const WS_URL = 'ws://159.75.129.77:2348/api';

const state = {
  token: '',
  refreshToken: '',
  email: '',
  password: 'E2e@Test123456',
  uid: 0,
};

const results = [];
let phase = '';

/**
 * ⚠️ **已知后端缺陷白名单**（2026-11-13）。
 *
 * 这些接口**已确认是后端 bug**（不是前端问题），详见
 * `docs/后端接口缺陷清单-E2E实测-2026-11-13.md`。
 *
 * 用法：`record(id, title, ok, detail, knownBugId?)`
 * —— 命中白名单时记为 `known`（不计入 FAIL），但**保留在报告里**。
 */
const KNOWN_BUGS = {
  B21: 'POST /fund/exchanges —— update_time varchar(10) 截断 ⇒ HTTP 500',
  B22: 'POST /ipo/subscribe —— update_time varchar(10) 截断 ⇒ HTTP 500',
  B23: 'POST /auth/send-code —— 60s 冷却只在 SMTP 失败时写入 ⇒ 可无限重发',
  B24: 'Socket 心跳协议不匹配（服务端 {"type":"ping"}，客户端只认 actions==="ping"）',
};

function setPhase(p) {
  phase = p;
  console.log(`\n${'='.repeat(70)}\n▶ ${p}\n${'='.repeat(70)}`);
}

/**
 * 记录一条断言结果。
 *
 * @param knownBugId 命中「已知后端缺陷」白名单的编号（如 `B21`）
 *   ⇒ 记为 `known`（不计入失败），但仍进报告。
 */
function record(id, title, ok, detail = '', knownBugId = null) {
  const isKnown = !ok && !!knownBugId && !!KNOWN_BUGS[knownBugId];
  const status = ok ? 'pass' : isKnown ? 'known' : 'fail';
  results.push({ phase, id, title, ok: !!ok, status, knownBug: knownBugId, detail });
  const icon = ok ? '  ✅' : isKnown ? '  ⚠️ ' : '  ❌';
  const tag = isKnown ? ` [已知后端缺陷 ${knownBugId}：${KNOWN_BUGS[knownBugId]}]` : '';
  console.log(`${icon} [${id}] ${title}${tag}${detail ? `\n       ${detail}` : ''}`);
  return ok;
}

function info(title, detail) {
  console.log(`     · ${title}${detail ? ` ⇒ ${detail}` : ''}`);
}

async function raw(method, path, { query, body, form, headers, auth = true } = {}) {
  let url = BASE + path;
  if (query) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') qs.append(k, String(v));
    }
    const s = qs.toString();
    if (s) url += (url.includes('?') ? '&' : '?') + s;
  }
  const h = { ...(headers || {}) };
  if (auth && state.token) h.Authorization = `Bearer ${state.token}`;
  let payload;
  if (form) {
    payload = form;
  } else if (body !== undefined) {
    h['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const t0 = Date.now();
  const res = await fetch(url, { method, headers: h, body: payload });
  const ms = Date.now() - t0;
  const text = await res.text();
  let json = null;
  let parseError = null;
  try {
    json = JSON.parse(text);
  } catch (e) {
    parseError = e instanceof Error ? e.message : String(e);
  }
  return {
    status: res.status,
    ms,
    text,
    code: json?.code,
    message: json?.message,
    data: json?.data,
    raw: json,
    parseError,
  };
}

const get = (p, o) => raw('GET', p, o);
const post = (p, body, o = {}) => raw('POST', p, { ...o, body });
const put = (p, body, o = {}) => raw('PUT', p, { ...o, body });
const del = (p, o) => raw('DELETE', p, o);

function setToken(t) { state.token = t || ''; }

/** 注册一个全新账号（真实验证码，测试环境直接返回 testCode） */
async function register(tag = 'e2e') {
  const email = `${tag}${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}@hst-e2e.test`;
  const password = state.password;

  const sc = await post('/auth/send-code', { email, scene: 'register' });
  if (sc.code !== 0) throw new Error(`send-code 失败: ${sc.code} ${sc.message}`);
  const verifyCode = sc.data?.testCode ?? sc.data?.code;

  const oc = await get('/auth/org-code/pick', { query: { afterId: 0, num: 10 } });
  const codes = oc.data?.list ?? oc.data?.codes ?? oc.data?.orgCodes ?? [];
  const list = (Array.isArray(codes) ? codes : (codes ? [codes] : [])).map((x) => (typeof x === 'string' ? x : x.code)).filter(Boolean);

  let reg = null;
  for (const c of list) {
    // 后端 register 只认 org / code（与前端 src/api/auth.ts 一致）
    reg = await post('/auth/register', {
      email, password, org: c, code: verifyCode,
    });
    if (reg.code === 0) break;
  }
  if (!reg || reg.code !== 0) {
    throw new Error(`register 失败: ${reg?.code} ${reg?.message}`);
  }
  state.email = email;
  state.password = password;
  state.uid = reg.data?.userId ?? reg.data?.uid ?? 0;
  if (!state.uid) {
    // 注册响应未必带 userId —— 用 profile 兜底取真实 uid
    const p = await get('/user/profile');
    state.uid = p.data?.userId ?? p.data?.uid ?? 0;
  }
  return { email, password, uid: state.uid, verifyCode, orgCode: list[0] };
}

async function login(email = state.email, password = state.password) {
  const lr = await post('/auth/login/password', { email, password });
  if (lr.code === 0) {
    setToken(lr.data?.accessToken ?? lr.data?.token);
    state.refreshToken = lr.data?.refreshToken ?? '';
    state.uid = lr.data?.userId ?? state.uid;
  }
  return lr;
}

async function ensureAccount(tag = 'e2e') {
  if (!state.email) await register(tag);
  const lr = await login();
  if (lr.code !== 0) throw new Error(`login 失败: ${lr.code} ${lr.message}`);
  return lr;
}

function summary() {
  const total = results.length;
  const pass = results.filter((r) => r.status === 'pass').length;
  const known = results.filter((r) => r.status === 'known');
  const fail = results.filter((r) => r.status === 'fail');
  console.log(
    `\n${'='.repeat(70)}\n汇总: ${pass}/${total} 通过，${known.length} 已知后端缺陷，${fail.length} 失败\n${'='.repeat(70)}`,
  );
  if (known.length) {
    console.log('\n已知后端缺陷（不计入失败，需后端修复）:');
    for (const k of known) {
      console.log(`  ⚠️  [${k.phase}] [${k.id}] ${k.title}\n       ${k.knownBug} · ${KNOWN_BUGS[k.knownBug]}\n       ${k.detail}`);
    }
  }
  if (fail.length) {
    console.log('\n失败项:');
    for (const f of fail) console.log(`  ❌ [${f.phase}] [${f.id}] ${f.title}\n       ${f.detail}`);
  }
  return { total, pass, known: known.length, fail };
}

module.exports = {
  BASE, WS_URL, state, results, KNOWN_BUGS,
  setPhase, record, info, raw, get, post, put, del, setToken,
  register, login, ensureAccount, summary,
};
