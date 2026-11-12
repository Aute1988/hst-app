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
import { API_BASE } from './config';
import { toBack } from './codeAdapter';

/** Socket 服务端口（后端默认，`1111.html` Socket 卡片标注 `ws://host:2348/api`） */
const SOCKET_PORT = 2348;

/** 从 HTTP API 基址推导 WS 基址 */
function socketBase(): string {
  const host = API_BASE.replace(/^https?:\/\//, '').split(':')[0];
  return `ws://${host}:${SOCKET_PORT}/api`;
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
 */
export function connectSocket(): void {
  if (sock && (sock.readyState === 0 || sock.readyState === 1)) return;
  manuallyClosed = false;
  emitStatus('connecting');

  let ws: WebSocket;
  try {
    ws = new WebSocket(socketBase());
  } catch {
    emitStatus('closed');
    return;
  }
  sock = ws;

  ws.onopen = () => {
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
        p.resolve({
          code: body?.code ?? 0,
          message: body?.message ?? '',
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
    /** 自动重连（除非手动关闭） */
    if (!manuallyClosed) {
      reconnectTimer = setTimeout(() => {
        connectSocket();
      }, 5000);
    }
  };
}

/** 关闭连接（不再自动重连） */
export function closeSocket(): void {
  manuallyClosed = true;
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
  try {
    await rpc('/user/sub', { action: 'sub', codes: back });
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
