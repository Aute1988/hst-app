/**
 * ⭐⭐ **自建行情后端的推送 Socket**（2026-11-28 新增）
 *
 * ## 为什么和 `socket.ts` 分开
 *
 * `src/api/socket.ts` 连的是**老后端**的 Socket 网关（`api.oqmpgz.cn:2348`），
 * 负责**账户/交易/消息**类推送（订单状态、用户消息…）。
 *
 * 而**行情推送**（价格、五档盘口）现在来自**我们自建的后端**：
 * ```
 * data.vbkr.app:2348  ← 我们的 WS 网关（market-backend/ws/main.py）
 * ```
 *
 * ⇒ 两者**协议不同**、**服务器不同** ⇒ 必须分开连。
 *
 * ## 协议
 *
 * 我们的网关**复刻了老后端的 `globevent` 格式** ⇒
 * 前端 `src/api/pushParser.ts` 的解析逻辑**一行不用改**。
 *
 * 订阅（与老后端一致，前端 `socket.ts` 的 `rpc('/user/sub')` 形式）：
 * ```json
 * { "actions": "/user/sub", "method": "POST", "code": "1-usersub",
 *   "data": { "action": "sub", "codes": ["sh600519"] } }
 * ```
 *
 * ⚠️ **不需要 token** —— 我们的网关不做鉴权（只推公开行情）。
 */
import { toBack } from './codeAdapter';
import { MARKET_API_BASE, MARKET_SOCKET_HOST } from './config';
import {
  setDemandSink,
  markSent,
  markUnsent,
} from './liveDemand';

const SOCKET_PORT = 2348;

/**
 * ⭐⭐⭐ **2026-11-30 —— 向上游后端登记「行情需求」**。
 *
 * ## 为什么
 *
 * 之前只有 **WS 网关**知道客户端订了哪些票，但**采集器不知道** ⇒
 * 采集器只能**每 10 秒全量拉** US 12444 只（实测单次 2.0 ~ 23.2 秒抖动）
 * ⇒ 数据源压力巨大 ⇒ 用户反馈「美股几分钟才推一下」。
 *
 * ⇒ 现在把需求**同步给后端**（`POST /market/quote-subscribe`）
 * ⇒ 采集器只拉客户**真正在看**的那几十只 ⇒ **毫秒级**。
 *
 * ⚠️ **失败不阻塞** —— 登记失败只是退回「全量拉」，不影响使用。
 *
 * ⚠️⚠️ **必须用 `MARKET_API_BASE`（带 `https://`）** ——
 *    `MARKET_SOCKET_HOST` 是**纯域名**（`data.vbkr.app`，无协议）
 *    ⇒ 直接 `fetch()` 会因「Invalid URL」失败。
 */

/** 登记需求（去抖，避免一次挂载风暴发几十个请求） */
let demandPostTimer: ReturnType<typeof setTimeout> | null = null;
let demandPostPending: { add: string[]; remove: string[] } | null = null;

function flushDemandToBackend(): void {
  const pending = demandPostPending;
  demandPostPending = null;
  if (!pending) return;

  /**
   * ⭐⭐⭐ **2026-12-01 P0 修复 —— add 与 remove 必须「分开发」**。
   *
   * ## 原来的 bug
   *
   * ```ts
   * const codes = pending.add.length ? pending.add : pending.remove;
   * const action = pending.add.length ? 'sub' : 'unsub';
   * ```
   *
   * ⇒ **一个批次里同时有 add 和 remove 时，只发 add，`remove` 被整批丢弃**。
   *
   * ## 后果（实测）
   *
   * 用户切页面时，**离开的票要 `unsub`、新打开的票要 `sub`**
   * ⇒ 两者天然落在**同一个 500ms 批次**里
   * ⇒ `remove` 永远发不出去
   * ⇒ 后端 `md:quote:subs` **只增不减**
   * ⇒ 实测在 `469 ↔ 500` 之间震荡，最终涨到 **467 个订阅**
   * ⇒ 采集器 WS 配额只有 **187** ⇒
   *    `quote demand overflow: 467 requested, capped at 187`
   * ⇒ **60% 的按需标的拿不到 WS 推送**（=「A 股更新推送慢」的真正根因）。
   *
   * ## 修法
   *
   * **两次独立请求**：先 `unsub`（把用户已经离开的摘掉），
   * 再 `sub`（把新打开的加进来）。
   *
   * ⚠️ **顺序很重要** —— 必须先 `unsub` 后 `sub`：
   *    否则同一个 code 若既在 add 又在 remove（组件重挂载），
   *    先 `sub` 会被后端的 `unsub` 误删。
   */
  const send = (action: 'sub' | 'unsub', codes: string[]): void => {
    if (!codes.length) return;
    fetch(`${MARKET_API_BASE}/market/quote-subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, codes }),
    }).catch(() => {
      /* 静默失败 —— 退回全量拉，功能不受影响 */
    });
  };

  // ⚠️ 先 unsub 再 sub（见上方说明）
  // ⚠️ 去重（同一批次可能重复 push 同一个 code）
  send('unsub', [...new Set(pending.remove)]);
  send('sub', [...new Set(pending.add)]);
}

function queueDemandToBackend(add: string[], remove: string[]): void {
  if (!demandPostPending) demandPostPending = { add: [], remove: [] };
  demandPostPending.add.push(...add);
  demandPostPending.remove.push(...remove);
  if (demandPostTimer) return;
  demandPostTimer = setTimeout(() => {
    demandPostTimer = null;
    flushDemandToBackend();
  }, 500);
}

/** 从 `MARKET_API_BASE` 推导 WS 地址（https ⇒ wss） */
function marketSocketBase(): string {
  const scheme = MARKET_SOCKET_HOST.startsWith('http')
    ? (MARKET_SOCKET_HOST.startsWith('https') ? 'wss' : 'ws')
    : 'wss';
  return `${scheme}://${MARKET_SOCKET_HOST}:${SOCKET_PORT}/api`;
}

/** 推送消息结构（与 `src/api/socket.ts` 的 `SocketMessage` 同构） */
export interface MarketSocketMessage {
  actions?: string;
  data?: unknown;
  code?: string;
  message?: string;
  type?: string;
}

type PushHandler = (m: MarketSocketMessage) => void;

let sock: WebSocket | null = null;
let connecting = false;
let manuallyClosed = false;
let reconnectAttempts = 0;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
const handlers = new Set<PushHandler>();
/**
 * ⚠️ **2026-11-30** —— `subscribed` 现在只装**按需登记**的 code
 *   （见 `liveDemand.ts`）⇒ 重连补发也只补这几十个。
 */
const subscribed = new Set<string>();
let seq = 0;

/**
 * 连接（幂等）。
 *
 * ⚠️ **不探端口** —— 我们的网关跟 API 同机、必然可用；
 *    探针反而会让弱网下首屏多等 2.5 秒。
 */
export function connectMarketSocket(): void {
  if (sock && (sock.readyState === 0 || sock.readyState === 1)) return;
  if (connecting) return;
  manuallyClosed = false;
  connecting = true;

  let ws: WebSocket;
  try {
    ws = new WebSocket(marketSocketBase());
  } catch {
    connecting = false;
    scheduleReconnect();
    return;
  }
  sock = ws;

  ws.onopen = () => {
    connecting = false;
    reconnectAttempts = 0;
    /** 重连后补发订阅 */
    if (subscribed.size) {
      void sendSub(Array.from(subscribed));
    }
  };

  ws.onmessage = (ev) => {
    let m: MarketSocketMessage;
    try {
      m = JSON.parse(String(ev.data)) as MarketSocketMessage;
    } catch {
      return;
    }
    /** 协议级心跳 */
    if (m.type === 'ping') {
      try {
        ws.send(JSON.stringify({ type: 'pong' }));
      } catch {
        /* ignore */
      }
      return;
    }
    handlers.forEach((h) => {
      try {
        h(m);
      } catch {
        /* 忽略单个回调异常 */
      }
    });
  };

  ws.onerror = () => {
    /* onclose 会紧随其后 */
  };

  ws.onclose = () => {
    sock = null;
    if (!manuallyClosed) scheduleReconnect();
  };
}

function scheduleReconnect(): void {
  if (manuallyClosed || reconnectTimer) return;
  const delay = Math.min(5000 * 2 ** reconnectAttempts, 60000);
  reconnectAttempts += 1;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectMarketSocket();
  }, delay);
}

async function sendSub(codes: string[]): Promise<void> {
  if (!codes.length || !sock || sock.readyState !== 1) return;
  seq += 1;
  try {
    sock.send(
      JSON.stringify({
        actions: '/user/sub',
        method: 'POST',
        code: `${seq}-usersub`,
        /**
         * ⭐⭐⭐ **能力协商**（2026-11-30）
         *
         * ## 为什么
         *
         * 服务端现在默认发 `globevent_batch`（一帧 N 个标的）⇒
         * 客户端只需 **parse 1 次** ⇒ 避免 2441 次重渲染导致的**整体卡死**。
         *
         * ⚠️ **老版 APK 不认识这个 actions** ⇒ 服务端收到 `caps` 后才发批量帧；
         *    不带 `caps` 的（老客户端）⇒ 服务端回退「每条一帧」的老格式。
         *
         * ⇒ **这个字段就是「我支持批量帧」的开关**。
         */
        data: { action: 'sub', codes, caps: ['batch'] },
      }),
    );
  } catch {
    /* ignore —— 会在 onopen 时补发 */
  }
}

/** 订阅行情推送（页面/详情页用） */
export async function subscribeMarketPush(codes: string[]): Promise<void> {
  if (!codes.length) return;
  const back = codes.map((c) => toBack(c));
  back.forEach((c) => subscribed.add(c));
  connectMarketSocket();
  await sendSub(back);
}

/**
 * ⭐⭐⭐ **2026-11-30** —— **按需订阅**（可见集登记器驱动）。
 *
 * ## 为什么
 *
 * 原来 App 订阅**整个市场**（实测 `ws sub: 20868 codes`）
 * ⇒ 服务端每 200ms 发一帧含 **~2441 项**的 JSON（**~500 KB/帧**）
 * ⇒ 手机每 200ms parse 500 KB ⇒ **打开 App 超 10 秒就卡死**。
 *
 * ## 现在
 *
 * 只订阅**屏幕上真在显示**的几十个标的（`liveDemand.ts` 登记）
 * ⇒ 帧体积从 ~500 KB 降到 **几 KB** ⇒ 不卡。
 *
 * ⚠️ **老版 APK 不受影响** —— 它不带 `caps` ⇒ 服务端回退单帧格式。
 */
setDemandSink((add, remove) => {
  const addBack = add.map((c) => toBack(c));
  const rmBack = remove.map((c) => toBack(c));
  if (addBack.length) {
    addBack.forEach((c) => subscribed.add(c));
    markSent(addBack);
    void sendSub(addBack);
  }
  if (rmBack.length) {
    rmBack.forEach((c) => subscribed.delete(c));
    markUnsent(rmBack);
    void sendUnsub(rmBack);
  }
  // ⭐⭐⭐ **2026-11-30** —— 同时登记到**后端**（让采集器只拉这几只）
  queueDemandToBackend(addBack, rmBack);
});

/** 发送退订 */
async function sendUnsub(codes: string[]): Promise<void> {
  if (!codes.length || !sock || sock.readyState !== 1) return;
  seq += 1;
  try {
    sock.send(
      JSON.stringify({
        actions: '/user/unsub',
        method: 'POST',
        code: `${seq}-userunsub`,
        data: { action: 'unsub', codes },
      }),
    );
  } catch {
    /* ignore */
  }
}

/** 退订 */
export async function unsubscribeMarketPush(codes: string[]): Promise<void> {
  if (!codes.length) return;
  const back = codes.map((c) => toBack(c));
  back.forEach((c) => subscribed.delete(c));
  if (!sock || sock.readyState !== 1) return;
  seq += 1;
  try {
    sock.send(
      JSON.stringify({
        actions: '/user/unsub',
        method: 'POST',
        code: `${seq}-userunsub`,
        data: { action: 'unsub', codes: back },
      }),
    );
  } catch {
    /* ignore */
  }
}

/** 注册推送回调 */
export function onMarketPush(h: PushHandler): () => void {
  handlers.add(h);
  return () => handlers.delete(h);
}

/** 当前是否已连接 */
export function isMarketSocketOpen(): boolean {
  return !!sock && sock.readyState === 1;
}

/** 关闭（不再自动重连） */
export function closeMarketSocket(): void {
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
