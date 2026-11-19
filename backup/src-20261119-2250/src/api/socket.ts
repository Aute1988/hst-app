/**
 * ⭐ **v2.6 Socket 客户端** —— 后端 Socket RPC（`ws://host:2348/api`）
 *
 * ## 协议（来自 `1111.html` 的 Socket 卡片 + 后端实测）
 *
 * 连接后服务端先推一条 `connect` 消息（带 `linkId`）：
 * ```json
 * { "actions": "connect", "msg": "ok", "data": { "linkId": "7f00..." } }
 * ```
 *
 * 请求格式（**必须是 JSON 字符串**）：
 * ```json
 * { "actions": "/user/sub", "method": "POST", "code": "1-usersub",
 *   "token": "<accessToken>", "data": { "action": "sub", "codes": ["600519"], "token": "<accessToken>" } }
 * ```
 *
 * ⚠️ **2026-11-12 实测要点**：
 *   ① `token` **必须同时放在顶层和 `data` 里** —— 只放顶层会返 `40100 未登录`；
 *   ② `data.codes` 必须是**真正的数组**（传 JSON 字符串会报「code / codes 不能为空」）；
 *   ③ `actions` 写路由（如 `/user/sub`）时走 **HTTP 语义**；
 *      写内置动作（`ping` / `sub` / `unsub` / `bindUser`）时走**推送通道**；
 *   ④ `ping` → 服务端回 `pong`（客户端应主动回 `pong` 保活）；
 *   ⑤ `/kline/sub` 后端**未实现**（`method not exists: Kline->sub()`）⇒ 不接。
 *
 * ## 为什么不用第三方库
 *
 * React Native 的 `WebSocket` 是**全局内置**的（不用 `ws` 包），
 * Expo / RN 0.88 原生支持 ⇒ 零新增依赖。
 */

import { getAccessToken } from './client';
import { API_BASE, SOCKET_HOST } from './config';
import { toBack } from './codeAdapter';
import { toUserMessage } from './userMessage';
import { waitForToken } from './tokenReady';

/** Socket 服务端口（后端默认，`1111.html` Socket 卡片标注 `ws://host:2348/api`） */
const SOCKET_PORT = 2348;

/**
 * ⚠️ **端口预检超时**（毫秒）。
 *
 * 预检只是「TCP 端口有没有人在听」的快速判断 ⇒ **必须短**，
 * 否则端口关闭时每次都要等满超时（拖慢退避节奏）。
 */
const PROBE_TIMEOUT = 2500;

/**
 * ⚠️ **重连退避**（2026-11-14 新增）。
 *
 * ## 为什么需要
 *
 * 后端 Socket 进程停掉时（实测 `2026-11-14`：`159.75.129.77:2348`
 * **ECONNREFUSED**，2340~2360 全关），前端原来**每 5 秒重连一次**：
 *
 * ```
 * new WebSocket('ws://159.75.129.77:2348/api')
 * → WebSocket connection to 'ws://159.75.129.77:2348/api' failed:
 * ```
 *
 * ⇒ 浏览器 / RN 控制台**每 5 秒刷一条红色报错**，用户以为 App 出故障；
 *    而实际上**行情完全正常** —— 因为 HTTP 轮询通道（`/market/quotes`，8 秒）
 *    一直在跑，Socket 只是**可选的加速通道**。
 *
 * ⇒ 现在：
 *   ① **先探端口**（HTTP GET 一次），端口没服务就**根本不构造 WebSocket**
 *      ⇒ 控制台**一条报错都没有**；
 *   ② 端口恢复后**自动重连**（退避 5s → 10s → 20s → 40s → 60s 封顶）。
 */
const RECONNECT_BASE = 5000;
const RECONNECT_MAX = 60000;

/** 从 HTTP API 基址推导 WS 基址 */
function socketBase(): string {
  const host = SOCKET_HOST || API_BASE.replace(/^https?:\/\//, '').split(':')[0];
  // ⚠️ API_BASE 是 https ⇒ Socket 也要走 wss://（否则混合内容会被浏览器拦）
  const scheme = API_BASE.startsWith('https://') ? 'wss' : 'ws';
  return `${scheme}://${host}:${SOCKET_PORT}/api`;
}

/** 从 HTTP API 基址推导 Socket 端口的 HTTP 探针地址 */
function socketProbeUrl(): string {
  const host = SOCKET_HOST || API_BASE.replace(/^https?:\/\//, '').split(':')[0];
  const scheme = API_BASE.startsWith('https://') ? 'https' : 'http';
  return `${scheme}://${host}:${SOCKET_PORT}/api`;
}

/**
 * ⚠️ **Socket 端口预检** —— 判断 `SOCKET_PORT` 上有没有服务在监听。
 *
 * ## 原理
 *
 * 用一次**普通 HTTP GET** 打 Socket 端口：
 * - 端口**没服务** ⇒ 立即 `ECONNREFUSED` ⇒ `fetch` 快速 reject；
 * - 端口**有服务**（Workerman 网关）⇒ 至少会回一个 HTTP 响应
 *   （握手不匹配时通常是 `400` / `101`）⇒ `fetch` resolve。
 *
 * ## 三态返回（关键）
 *
 * | 返回 | 含义 | 动作 |
 * |---|---|---|
 * | `'open'` | 端口确定有服务 | 构造 WebSocket |
 * | `'closed'` | 端口确定没服务 | **不构造**（控制台零报错） |
 * | `'unknown'` | 超时 / 环境不可靠 | **照常构造**（保守） |
 *
 * ## ⚠️ 为什么超时必须算 `unknown` 而不是 `closed`
 *
 * ① 网关可能对普通 GET **不响应而一直挂着** ⇒ 超时不代表端口没服务；
 * ② 某些环境（企业代理 / 沙箱）里 `fetch` 到任意端口都会**超时** ⇒
 *    若把超时当「关闭」，推送会**永久连不上**（后端明明是好的）。
 *
 * ⇒ **宁可多一条控制台报错，也不能因误判永久失去推送能力。**
 *
 * ## ⚠️ Web 端必须用 `mode: 'no-cors'`
 *
 * 浏览器里这是**跨域**请求（页面在 8099，Socket 在 2348），
 * Workerman 网关**不返回** CORS 头 ⇒ 普通 `fetch` 会被浏览器拦成
 * `TypeError: Failed to fetch` ⇒ **与「端口没服务」完全同形** ⇒ 误判。
 *
 * ⇒ `no-cors` 下：
 *   - 端口有服务且有响应 ⇒ resolve（`opaque` response）；
 *   - 端口没服务（连接被拒）⇒ reject ⇒ 两者可区分。
 */
async function probeSocketPort(): Promise<'closed' | 'open' | 'unknown'> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), PROBE_TIMEOUT);
  try {
    await fetch(socketProbeUrl(), {
      method: 'GET',
      signal: ctrl.signal,
      /**
       * ⚠️ `no-cors` —— 跨域下普通 fetch 会被 CORS 拦掉，
       *    与「连接被拒」同形 ⇒ 无法区分端口开关。
       */
      mode: 'no-cors',
    } as RequestInit);
    return 'open';
  } catch (e) {
    /**
     * 超时 ⇒ 端口状态不明（代理 / 网关不响应）⇒ `unknown`。
     * 其余（连接被拒 / DNS 失败）⇒ 端口大概率没服务 ⇒ `closed`。
     */
    const name = (e as Error)?.name;
    if (name === 'AbortError') return 'unknown';
    return 'closed';
  } finally {
    clearTimeout(timer);
  }
}

/** Socket 服务端消息 */
interface SocketMessage {
  actions?: string;
  code?: string;
  msg?: string;
  data?: unknown;
  /** RPC 响应体（与 HTTP 响应同构） */
  content?: string;
  domain?: string;
  /**
   * ⚠️ **Workerman 协议级心跳帧**（2026-11-13 实测）。
   *
   * GatewayWorker 每 30s 发 `{"type":"ping"}`（配置 `pingData`），
   * **没有 `actions` 字段** ⇒ 走不到下面的 `actions === 'ping'` 分支。
   */
  type?: string;
}

/** 单次 RPC 的结果 */
export interface SocketRpcResult<T = unknown> {
  code: number;
  message: string;
  data: T | null;
}

/** 待回应的 RPC（按 `code` 匹配） */
type Pending = {
  resolve: (v: SocketRpcResult) => void;
  reject: (e: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

let sock: WebSocket | null = null;
let seq = 0;
let linkId: string | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let manuallyClosed = false;
/** ⚠️ 是否正在「探端口 → 连 WS」的异步流程中（防重复并发） */
let connecting = false;
/** ⚠️ 连续失败次数（退避用） */
let reconnectAttempts = 0;
/** ⚠️ 连续「预检判定端口关闭」次数（强制直连兜底用） */
let closedProbes = 0;
const pending = new Map<string, Pending>();

/** 订阅了推送的代码集合（重连后需要重新订阅） */
const subscribedCodes = new Set<string>();

/** 推送回调（K线 / 行情推送） */
type PushHandler = (m: SocketMessage) => void;
const pushHandlers = new Set<PushHandler>();

/** 连接状态回调 */
type StatusHandler = (status: 'connecting' | 'open' | 'closed') => void;
const statusHandlers = new Set<StatusHandler>();

function emitStatus(s: 'connecting' | 'open' | 'closed'): void {
  statusHandlers.forEach((h) => {
    try {
      h(s);
    } catch {
      /* 忽略单个回调异常 */
    }
  });
}

/**
 * 建立 Socket 连接（幂等 —— 已连接时直接返回）。
 *
 * ⚠️ 审计模式不连（保持原型基线）。
 *
 * ⚠️ **2026-11-14：先探端口再连** —— 端口没服务时**不构造 WebSocket**，
 *    避免控制台每 5 秒刷一条 `WebSocket connection ... failed` 红色报错
 *    （此时行情完全正常，HTTP 轮询通道在工作）。
 */
export function connectSocket(): void {
  if (sock && (sock.readyState === 0 || sock.readyState === 1)) return;
  if (connecting) return;
  manuallyClosed = false;
  connecting = true;
  emitStatus('connecting');

  /**
   * ⚠️ **异步探端口** ⇒ 这里必须走 async 流程。
   */
  void (async () => {
    const probe = await probeSocketPort();
    if (manuallyClosed) {
      connecting = false;
      return;
    }
    /**
     * ⚠️ **每 6 次「端口关闭」后强制直连一次**（防预检误判兜底）。
     *
     * 某些环境（企业代理 / 沙箱）里 `fetch` 到**任何**端口都会超时或被代理
     * 拦截成 `closed` ⇒ 若完全信任预检，推送会**永久连不上**。
     *
     * ⇒ 每 6 次预检失败后，**无视预检直接构造一次 WebSocket**：
     *   - 后端确实没服务 ⇒ 多一条控制台报错（可接受，频率极低）；
     *   - 后端其实是好的 ⇒ **推送恢复**。
     *
     * 6 次 × 退避（5+10+20+40+60+60 = 195s）⇒ 约 3 分钟一轮兜底。
     */
    const forceDirect = probe === 'closed' && closedProbes >= 5;
    if (probe === 'closed' && !forceDirect) {
      closedProbes += 1;
      /**
       * 端口确定没服务 ⇒ **不构造 WebSocket**（控制台零报错）。
       * 安排退避重试 —— 后端恢复后会自动接上。
       */
      connecting = false;
      emitStatus('closed');
      scheduleReconnect();
      return;
    }
    if (forceDirect) {
      closedProbes = 0;
    }
    openSocket();
  })();
}

/**
 * ⚠️ **真正构造 WebSocket** —— 端口探测通过（或状态未知）后调用。
 */
function openSocket(): void {
  let ws: WebSocket;
  try {
    ws = new WebSocket(socketBase());
  } catch {
    connecting = false;
    emitStatus('closed');
    scheduleReconnect();
    return;
  }
  sock = ws;
  connecting = false;

  ws.onopen = () => {
    /** ✅ 连上 ⇒ 退避计数归零 */
    reconnectAttempts = 0;
    closedProbes = 0;
    emitStatus('open');
    /** 重连后补发订阅 */
    if (subscribedCodes.size) {
      void rpc('/user/sub', {
        action: 'sub',
        codes: Array.from(subscribedCodes),
      });
    }
  };

  ws.onmessage = (ev) => {
    let m: SocketMessage;
    try {
      m = JSON.parse(String(ev.data)) as SocketMessage;
    } catch {
      return;
    }
    /** `connect` ⇒ 记录服务端下发的 `linkId` */
    if (m.actions === 'connect') {
      const d = m.data as { linkId?: string } | undefined;
      if (d?.linkId) linkId = d.linkId;
      return;
    }
    /** `ping` ⇒ 回 `pong` 保活 */
    if (m.actions === 'ping') {
      sendRaw({ actions: 'pong', method: 'POST', code: 'pong', token: token(), data: {} });
      return;
    }
    /**
     * ⚠️ **Workerman 协议级心跳**（2026-11-13 实测）。
     *
     * GatewayWorker 的 `pingData` = `{"type":"ping"}` ⇒ 服务端每 30s 推一帧，
     * **只有 `type` 字段、没有 `actions`** ⇒ 上面那个 `actions === 'ping'` 分支
     * **永远匹配不到** ⇒ 客户端从不回心跳。
     *
     * 后端 `pingNotResponseLimit = 0`（不因缺心跳断连）⇒ 目前不会掉线，
     * 但这是**协议不匹配**：一旦后端开启心跳超时回收，所有长连接会被误杀。
     *
     * ⇒ 这里补上：收到 `type === 'ping'` 时回一帧 `{"type":"pong"}`（协议级）。
     * 同时保留 `actions === 'ping'` 分支（应用层 ping）⇒ 双保险。
     */
    if (m.type === 'ping') {
      sendRaw({ type: 'pong' } as unknown as Record<string, unknown>);
      return;
    }
    /** RPC 响应（按 `code` 匹配） */
    if (m.code && pending.has(m.code)) {
      const p = pending.get(m.code);
      if (p) {
        pending.delete(m.code);
        clearTimeout(p.timer);
        const body = (m.data ?? {}) as {
          code?: number;
          message?: string;
          data?: unknown;
        };
        /**
         * ⚠️ **面向用户的文案**（2026-11-16）。
         *
         * Socket RPC 响应体与 HTTP 同构（`{ code, message, data }`），
         * 后端也会返回「未登录 / token 失效」这类内部术语 ⇒ 走同一套翻译规则。
         */
        const rawMessage = body?.message ?? '';
        p.resolve({
          code: body?.code ?? 0,
          message: toUserMessage(body?.code ?? 0, rawMessage, ''),
          data: (body?.data ?? null) as unknown,
        });
        return;
      }
    }
    /** 推送消息 */
    pushHandlers.forEach((h) => {
      try {
        h(m);
      } catch {
        /* 忽略单个回调异常 */
      }
    });
  };

  ws.onerror = () => {
    /* onclose 会紧随其后，统一在那里处理 */
  };

  ws.onclose = () => {
    sock = null;
    linkId = null;
    emitStatus('closed');
    /** 拒绝所有未完成的 RPC */
    pending.forEach((p) => {
      clearTimeout(p.timer);
      p.reject(new Error('连接已关闭'));
    });
    pending.clear();
    /** 自动重连（除非手动关闭）—— 走退避，避免刷屏 */
    if (!manuallyClosed) scheduleReconnect();
  };
}

/**
 * ⚠️ **退避重连**（2026-11-14 新增）。
 *
 * 后端 Socket 停掉时，避免每 5 秒构造一次 WebSocket（控制台刷红字）。
 *
 * 退避序列：5s → 10s → 20s → 40s → 60s（封顶）。
 * ⇒ **首次失败后 60 秒内最多 5 次尝试**，之后每分钟 1 次。
 * ⇒ 端口恢复后**最多 60 秒**自动接上推送。
 */
function scheduleReconnect(): void {
  if (manuallyClosed) return;
  if (reconnectTimer) return;
  const delay = Math.min(RECONNECT_BASE * 2 ** reconnectAttempts, RECONNECT_MAX);
  reconnectAttempts += 1;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectSocket();
  }, delay);
}

/** 关闭连接（不再自动重连） */
export function closeSocket(): void {
  manuallyClosed = true;
  connecting = false;
  reconnectAttempts = 0;
  closedProbes = 0;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (sock) {
    try {
      sock.close();
    } catch {
      /* ignore */
    }
    sock = null;
  }
}

/** 当前是否已连接 */
export function isSocketOpen(): boolean {
  return !!sock && sock.readyState === 1;
}

function token(): string {
  return getAccessToken() ?? '';
}

/** 底层发送 */
function sendRaw(payload: Record<string, unknown>): boolean {
  if (!sock || sock.readyState !== 1) return false;
  try {
    sock.send(JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

/**
 * 发起一次 Socket RPC（等价于一次 HTTP 请求）。
 *
 * @param actions 路由（如 `/user/sub`）或内置动作（`ping` / `sub` / `bindUser`）
 * @param data 请求参数
 * @param timeout 超时（毫秒），默认 15s
 */
export function rpc<T = unknown>(
  actions: string,
  data: Record<string, unknown> = {},
  timeout = 15000,
): Promise<SocketRpcResult<T>> {
  return new Promise((resolve, reject) => {
    if (!isSocketOpen()) {
      reject(new Error('Socket 未连接'));
      return;
    }
    seq += 1;
    const code = `${seq}-${actions}`;
    const tk = token();
    const timer = setTimeout(() => {
      pending.delete(code);
      reject(new Error(`Socket 响应超时(${timeout}ms)`));
    }, timeout);
    pending.set(code, {
      resolve: resolve as (v: SocketRpcResult) => void,
      reject,
      timer,
    });
    const ok = sendRaw({
      actions,
      method: 'POST',
      code,
      token: tk,
      /** ⚠️ token 必须**同时**放在 `data` 里（否则后端返 40100） */
      data: { ...data, token: tk, linkId },
    });
    if (!ok) {
      clearTimeout(timer);
      pending.delete(code);
      reject(new Error('Socket 发送失败'));
    }
  });
}

/**
 * ⭐ **订阅行情推送**（`POST /user/sub`）
 *
 * @param codes 标的代码（前端纯码即可，后端会自动归一：`600519` / `00700` / `gb_aapl`）
 *
 * ⚠️ **2026-11-12 实测** —— 后端**严格区分大小写**：
 *   `AAPL` → `invalid:["AAPL"]`；`usAAPL` → `40400 无有效可订阅标的`；
 *   `gb_aapl` → ✅ `subscribed:true`；**`gb_AAPL` → `invalid:["gb_AAPL"]`**。
 *   ⇒ 统一走 `toBack()`（已输出**小写** `gb_xxx`）。
 *
 * ⚠️ A 股 / 港股后端**两种格式都收**：`600519` 与 `sh600519` 均成功，
 *   返回都归一成 `600519`。
 */
export async function subscribeQuotePush(codes: string[]): Promise<void> {
  if (!codes.length) return;
  const back = codes.map((c) => toBack(c));
  back.forEach((c) => subscribedCodes.add(c));
  connectSocket();
  /**
   * ⭐ **2026-11-16 P0 修复** —— **等 token 就绪再发订阅**。
   *
   * ## 原来的问题（实测）
   *
   * 实测 `/user/sub` 在**不带 token** 时返回：
   * ```json
   * {"code":40100,"message":"未登录 / token 失效","data":null}
   * ```
   *
   * 而 `SocketGate` 首次连接时 **token 往往还没恢复**
   * （`useSessionBootstrap` 是异步读 AsyncStorage）
   * ⇒ 订阅**静默失败**（下面的 `catch` 把它吞了）
   * ⇒ 之后即使 token 恢复了，**也没有重新订阅** ⇒ 推送永远不生效。
   *
   * ⇒ 现在：先 `waitForToken()`，拿到 token 再发订阅。
   */
  const tk = await waitForToken();
  if (!tk) {
    /* 未登录 ⇒ 后端会拒；`subscribedCodes` 已记下，重连时会自动补发 */
    return;
  }
  try {
    /**
     * ⚠️ **订阅失败要能被发现**（2026-11-16）。
     *
     * 原来只 `catch` 不看结果 ⇒ 后端返 `40100` / `invalid:[...]`
     * 也当成「成功」⇒ 推送不通却毫无线索。
     *
     * ⇒ 现在把失败**记下来**（供调试），但不抛 —— 不影响页面。
     */
    const r = await rpc('/user/sub', { action: 'sub', codes: back });
    if (r && typeof r.code === 'number' && r.code !== 0) {
      console.warn('[socket] 行情订阅被拒', r.code, r.message);
    }
  } catch {
    /* 连接未就绪 —— 会在 onopen 时补发 */
  }
}

/** 取消订阅行情推送 */
export async function unsubscribeQuotePush(codes: string[]): Promise<void> {
  const back = codes.map((c) => toBack(c));
  back.forEach((c) => subscribedCodes.delete(c));
  if (!isSocketOpen()) return;
  try {
    await rpc('/user/sub', { action: 'unsub', codes: back });
  } catch {
    /* ignore */
  }
}

/** 注册推送回调（返回取消注册函数） */
export function onSocketPush(h: PushHandler): () => void {
  pushHandlers.add(h);
  return () => pushHandlers.delete(h);
}

/** 注册连接状态回调（返回取消注册函数） */
export function onSocketStatus(h: StatusHandler): () => void {
  statusHandlers.add(h);
  return () => statusHandlers.delete(h);
}

/** 当前 linkId（连接建立后由服务端下发） */
export function getLinkId(): string | null {
  return linkId;
}
