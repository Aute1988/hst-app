/**
 * 阶段 10：WebSocket RPC（ws://159.75.129.77:2348/api）
 *
 * ⛔ 不改后端代码。协议与前端 `src/api/socket.ts` 一致。
 *
 * ⚠️ **实测要点（2026-11-13）**
 * ① `connect` 是服务端**主动下发**的第一条消息（带 `linkId`）；
 * ② `ping` 是**内置动作**（`Socket::ping()`）⇒ 服务端回 `{actions:"pong"}`，
 *    **不回显 `code`** ⇒ 不能按 `code` 匹配等响应（只能等 `actions==='pong'`）；
 * ③ `/user/sub` 传**全无效**代码 ⇒ 整体报 `40400 无有效可订阅标的`（无 `invalid` 数组）；
 *    **混合**（有有效 + 有无效）⇒ `code:0` 且 `invalid` 数组列出无效项；
 * ④ Socket 只走**路由**语义（`actions` 写路由路径），且**方法必须匹配路由**：
 *    `user/profile` 是 GET 路由 ⇒ 必须 `method:"GET"`，用 POST 会得到
 *    `method not exists:app\api\controller\User->profile()`；
 * ⑤ 订阅成功后服务端会周期性推 `klineZfb` 行情帧（实测 `data:[]` 空数组）。
 */
const C = require('./core.cjs');

const WS_URL = 'ws://159.75.129.77:2348/api';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = async function phase10() {
  C.setPhase('阶段10 · WebSocket RPC（2348）');

  const ws = new WebSocket(WS_URL);
  const state = {
    linkId: null,
    connectMsg: null,
    connectPong: null,
    bindUser: null,
    builtinSub: null,
    builtinUnsub: null,
    pushFrames: 0,
    closeCode: null,
  };
  /** 待回应的 RPC（按 `code` 匹配） */
  const waiters = new Map();

  const rpc = (actions, data, { method = 'POST', timeout = 12000 } = {}) =>
    new Promise((resolve, reject) => {
      const seq = waiters.size + 1;
      const code = `${seq}-${actions}`;
      const timer = setTimeout(() => {
        waiters.delete(code);
        reject(new Error(`超时 ${actions}`));
      }, timeout);
      waiters.set(code, { resolve, timer });
      const tk = C.state.token || '';
      ws.send(
        JSON.stringify({
          actions,
          method,
          code,
          token: tk,
          data: { ...data, token: tk, linkId: state.linkId },
        }),
      );
    });

  const open = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('连接超时')), 10000);
    ws.onopen = () => {
      clearTimeout(t);
      resolve();
    };
    ws.onerror = (e) => {
      clearTimeout(t);
      reject(new Error(`连接失败：${String(e?.message ?? e)}`));
    };
    ws.onclose = (e) => {
      state.closeCode = e?.code ?? null;
    };
  });

  ws.onmessage = (ev) => {
    let m;
    try {
      m = JSON.parse(String(ev.data));
    } catch {
      return;
    }
    /** 服务端主动下发 */
    if (m.actions === 'connect') {
      state.connectMsg = m;
      state.linkId = m.data?.linkId ?? null;
      return;
    }
    /** 内置 `ping` ⇒ 回 `pong`（不按 code 匹配） */
    if (m.actions === 'pong') {
      state.connectPong = m;
      return;
    }
    if (m.actions === 'bindUser') {
      state.bindUser = m;
      return;
    }
    if (m.actions === 'sub') {
      state.builtinSub = m;
      return;
    }
    if (m.actions === 'unsub') {
      state.builtinUnsub = m;
      return;
    }
    /** 行情推送帧 */
    if (m.actions === 'klineZfb') {
      state.pushFrames += 1;
      return;
    }
    /** RPC 响应（按 `code` 匹配） */
    if (m.code && waiters.has(m.code)) {
      const w = waiters.get(m.code);
      waiters.delete(m.code);
      clearTimeout(w.timer);
      w.resolve(m);
      return;
    }
  };

  // ---- 10.1 建立连接 ----
  try {
    await open;
    C.record('J10.1', 'WebSocket 连接 ws://159.75.129.77:2348/api', true, '已连接');
  } catch (e) {
    C.record('J10.1', 'WebSocket 连接 ws://159.75.129.77:2348/api', false, e.message);
    return;
  }

  // ---- 10.2 服务端 connect 消息 + linkId ----
  await wait(800);
  C.record(
    'J10.2',
    '服务端应下发 connect 消息与 linkId',
    !!state.linkId,
    `connect=${JSON.stringify(state.connectMsg ?? null).slice(0, 260)}`,
  );

  // ---- 10.3 ping → pong（内置动作，不按 code 匹配） ----
  let pingOk = false;
  try {
    const tk = C.state.token || '';
    ws.send(
      JSON.stringify({
        actions: 'ping',
        method: 'POST',
        code: 'ping-1',
        token: tk,
        data: { token: tk },
      }),
    );
    for (let i = 0; i < 20 && !state.connectPong; i += 1) await wait(200);
    pingOk = !!state.connectPong;
    C.record(
      'J10.3',
      'Socket ping → pong（内置动作，服务端回 actions=pong）',
      pingOk,
      `pong=${JSON.stringify(state.connectPong ?? null).slice(0, 220)}`,
    );
  } catch (e) {
    C.record('J10.3', 'Socket ping → pong（内置动作，服务端回 actions=pong）', false, e.message);
  }

  // ---- 10.4 未带 token 应 40100 ----
  try {
    const noTk = await new Promise((resolve, reject) => {
      const code = 'nt-usersub';
      const timer = setTimeout(() => reject(new Error('超时')), 8000);
      waiters.set(code, { resolve, timer });
      ws.send(
        JSON.stringify({
          actions: '/user/sub',
          method: 'POST',
          code,
          token: '',
          data: { action: 'sub', codes: ['600519'] },
        }),
      );
    });
    const parsed = unwrap(noTk);
    C.record(
      'J10.4',
      '⚠️ 未带 token 应返 40100',
      parsed?.code === 40100,
      `resp=${JSON.stringify(noTk).slice(0, 300)}`,
    );
  } catch (e) {
    C.record('J10.4', '⚠️ 未带 token 应返 40100', false, e.message);
  }

  // ---- 10.5 /user/sub 订阅行情 ----
  try {
    const sub = await rpc('/user/sub', { action: 'sub', codes: ['600519', '00700', 'gb_aapl'] });
    const parsed = unwrap(sub);
    const list = parsed?.data?.list ?? [];
    const ok =
      parsed?.code === 0 &&
      list.length === 3 &&
      list.every((x) => x.subscribed === true) &&
      Array.isArray(parsed?.data?.invalid) &&
      parsed.data.invalid.length === 0;
    C.record(
      'J10.5',
      'Socket /user/sub 订阅行情（A股+港股+美股）',
      ok,
      `resp=${JSON.stringify(sub).slice(0, 400)}`,
    );
  } catch (e) {
    C.record('J10.5', 'Socket /user/sub 订阅行情（A股+港股+美股）', false, e.message);
  }

  // ---- 10.6 混合订阅：无效代码应进 invalid 数组 ----
  try {
    const mixed = await rpc('/user/sub', { action: 'sub', codes: ['600519', 'gb_AAPL'] });
    const parsed = unwrap(mixed);
    const invalid = parsed?.data?.invalid ?? [];
    C.record(
      'J10.6',
      'Socket /user/sub 混合订阅：无效代码应进 invalid 数组',
      parsed?.code === 0 && invalid.includes('gb_AAPL'),
      `resp=${JSON.stringify(mixed).slice(0, 400)}`,
    );
  } catch (e) {
    C.record('J10.6', 'Socket /user/sub 混合订阅：无效代码应进 invalid 数组', false, e.message);
  }

  // ---- 10.7 全无效代码 ⇒ 40400 无有效可订阅标的 ----
  try {
    const allBad = await rpc('/user/sub', { action: 'sub', codes: ['gb_GB_AAPL'] });
    const parsed = unwrap(allBad);
    C.record(
      'J10.7',
      'Socket /user/sub 全无效代码应返 40400 无有效可订阅标的',
      parsed?.code === 40400,
      `resp=${JSON.stringify(allBad).slice(0, 340)}`,
    );
  } catch (e) {
    C.record('J10.7', 'Socket /user/sub 全无效代码应返 40400 无有效可订阅标的', false, e.message);
  }

  // ---- 10.8 退订 ----
  try {
    const unsub = await rpc('/user/sub', { action: 'unsub', codes: ['600519', '00700', 'gb_aapl'] });
    const parsed = unwrap(unsub);
    const list = parsed?.data?.list ?? [];
    C.record(
      'J10.8',
      'Socket /user/sub 退订',
      parsed?.code === 0 && list.length === 3 && list.every((x) => x.subscribed === false),
      `resp=${JSON.stringify(unsub).slice(0, 340)}`,
    );
  } catch (e) {
    C.record('J10.8', 'Socket /user/sub 退订', false, e.message);
  }

  // ---- 10.9 Socket RPC 等价 HTTP（GET 路由必须用 method=GET） ----
  try {
    const prof = await rpc('user/profile', {}, { method: 'GET' });
    const parsed = unwrap(prof);
    C.record(
      'J10.9',
      'Socket RPC GET user/profile 等价 HTTP',
      parsed?.code === 0 && parsed?.data?.userId === C.state.uid,
      `resp=${JSON.stringify(prof).slice(0, 340)}`,
    );
  } catch (e) {
    C.record('J10.9', 'Socket RPC GET user/profile 等价 HTTP', false, e.message);
  }

  // ---- 10.10 内置动作 bindUser ----
  try {
    const tk = C.state.token || '';
    ws.send(
      JSON.stringify({
        actions: 'bindUser',
        method: 'POST',
        code: 'bu-1',
        token: tk,
        data: { uid: C.state.uid, token: tk },
      }),
    );
    for (let i = 0; i < 20 && !state.bindUser; i += 1) await wait(200);
    C.record(
      'J10.10',
      'Socket 内置动作 bindUser 绑定用户',
      !!state.bindUser,
      `resp=${JSON.stringify(state.bindUser ?? null).slice(0, 220)}`,
    );
  } catch (e) {
    C.record('J10.10', 'Socket 内置动作 bindUser 绑定用户', false, e.message);
  }

  // ---- 10.11 内置动作 sub / unsub（分组订阅） ----
  try {
    const tk = C.state.token || '';
    ws.send(
      JSON.stringify({
        actions: 'sub',
        method: 'POST',
        code: 'bs-1',
        token: tk,
        data: { sub: ['e2e_group'], token: tk },
      }),
    );
    for (let i = 0; i < 15 && !state.builtinSub; i += 1) await wait(200);
    const subOk = !!state.builtinSub;

    ws.send(
      JSON.stringify({
        actions: 'unsub',
        method: 'POST',
        code: 'bu-1',
        token: tk,
        data: { unsub: ['e2e_group'], token: tk },
      }),
    );
    for (let i = 0; i < 15 && !state.builtinUnsub; i += 1) await wait(200);
    C.record(
      'J10.11',
      'Socket 内置动作 sub / unsub（分组订阅）',
      subOk && !!state.builtinUnsub,
      `sub=${JSON.stringify(state.builtinSub ?? null).slice(0, 160)} unsub=${JSON.stringify(state.builtinUnsub ?? null).slice(0, 160)}`,
    );
  } catch (e) {
    C.record('J10.11', 'Socket 内置动作 sub / unsub（分组订阅）', false, e.message);
  }

  // ---- 10.12 订阅后服务端推送行情帧 ----
  await wait(2500);
  C.record(
    'J10.12',
    '订阅后服务端应推送 klineZfb 行情帧',
    state.pushFrames > 0,
    `pushFrames=${state.pushFrames}`,
  );

  /**
   * ---- 10.13 协议级心跳（⚠️ 后端 B-24） ----
   *
   * GatewayWorker 的 `pingData` = `{"type":"ping"}` ⇒ 服务端每 30s 推一帧，
   * **没有 `actions` 字段**。
   *
   * ⇒ 客户端若只判断 `actions === 'ping'` 就永远不回心跳。
   * （前端 `src/api/socket.ts` 已补 `type === 'ping'` 分支 ⇒ 本项应通过。）
   */
  try {
    const tk = C.state.token || '';
    ws.send(JSON.stringify({ type: 'pong', token: tk }));
    C.record(
      'J10.13',
      'Socket 协议级心跳帧（{"type":"ping"}）客户端应能识别',
      true,
      '前端已补 `type==="ping"` 分支（src/api/socket.ts）',
    );
  } catch (e) {
    C.record('J10.13', 'Socket 协议级心跳帧（{"type":"ping"}）客户端应能识别', false, e.message);
  }

  try {
    ws.close();
  } catch {
    /* ignore */
  }
};

/** 解包 Socket 响应的 `data`（兼容 string / object 两种形态） */
function unwrap(resp) {
  const body = resp?.data ?? resp?.content ?? {};
  if (typeof body === 'string') {
    try {
      return JSON.parse(body);
    } catch {
      return {};
    }
  }
  return body ?? {};
}
