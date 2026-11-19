/**
 * ⭐ **行情推送解析** —— 把后端 Socket 推送翻译成「代码 → 价格」映射。
 *
 * ## 后端实际推送格式（2026-11-15 实测）
 *
 * 后端一共会推 3 种 `actions`，前端都要能认：
 *
 * ### ① `klineZfb` —— 涨跌幅榜（**全组广播** `Gateway::sendToGroup('api', ...)`）
 *
 * ```json
 * { "actions": "klineZfb",
 *   "data": [ { "symbol": "sz000568",
 *               "change": 3.73,
 *               "type": "sina",
 *               "latest_kline": { "t":1794553200, "o":79.6, "c":79.6, "h":79.6,
 *                                 "l":79.6, "v":105300, "symbol":"sz000568",
 *                                 "p":79.6, "name":"", "prev":0,
 *                                 "change_amount":0, "change_percent":0, "x":false },
 *               "cury": { "title":"泸州老窖", "name":"000568", "icon":"" } } ] }
 * ```
 *
 * ⇒ 价格在 `data[i].latest_kline.p`（`c` 是收盘价，`p` 是最新价）。
 *
 * ### ② `globevent` —— 单标的 K 线（**按 symbol 分组** `sendToGroup($symbol, ...)`）
 *
 * ```json
 * { "actions": "globevent",
 *   "data": { "type": "newKline",
 *             "data": { "s": "sz000568",
 *                        "k": { "symbol":"sz000568", "p":79.6, "c":79.6, ... } } } }
 * ```
 *
 * ⇒ 代码在 `data.data.s`，价格在 `data.data.k.p`。
 *
 * ### ③ `sendUserMessage` —— 用户定向消息（`Gateway::sendToUid`）
 *
 * ```json
 * { "actions": "sendUserMessage", "data": { "data": {...}, "type": "xxx" } }
 * ```
 *
 * ⇒ **不是行情**，交给消息中心处理（见 `src/screens/MessagesScreen.tsx`）。
 *
 * ## ⚠️ 为什么之前推送「通了但价格不动」
 *
 * 旧实现只认「单条 `data.code` + `data.p`」⇒
 * 与 ①② 的真实结构**完全不匹配** ⇒ 一条都写不进价格表，
 * 页面只能靠 8 秒 HTTP 轮询更新（看起来「推送没生效」）。
 */
import { toFront } from '../api/codeAdapter';

/** 后端推送的原始消息（与 `src/api/socket.ts` 的 `SocketMessage` 同构） */
export interface RawPushMessage {
  actions?: string;
  code?: string;
  msg?: string;
  data?: unknown;
  content?: string;
  domain?: string;
  type?: string;
}

/** `klineZfb` 单条 */
interface KlineZfbItem {
  symbol?: string;
  type?: string;
  latest_kline?: { p?: number; c?: number; close?: number; v?: number; t?: number };
  p?: number;
  /** 备用：有些推送把代码放在 cury.name */
  cury?: { name?: string; title?: string };
}

/** `globevent` 结构 */
interface GlobEventData {
  type?: string;
  data?: { s?: string; k?: { p?: number; c?: number; symbol?: string } };
}

/** 从候选值里挑一个合法价格 */
function pickPrice(...vals: (number | undefined)[]): number | null {
  for (const v of vals) {
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v;
  }
  return null;
}

/**
 * 解析一条推送消息 → 价格映射。
 *
 * @param m 原始推送消息
 * @returns `前端纯代码 → 最新价`；没有行情时返回 `null`
 */
export function parsePushPrices(m: RawPushMessage): Record<string, number> | null {
  /* ---------- ① `klineZfb`（数组） ---------- */
  if (Array.isArray(m.data)) {
    const map: Record<string, number> = {};
    for (const raw of m.data as KlineZfbItem[]) {
      const code = raw?.symbol ?? raw?.cury?.name;
      if (!code) continue;
      const p = pickPrice(
        raw?.latest_kline?.p,
        raw?.latest_kline?.c,
        raw?.latest_kline?.close,
        raw?.p,
      );
      if (p == null) continue;
      map[toFront(code)] = p;
    }
    return Object.keys(map).length ? map : null;
  }

  /* ---------- ② `globevent`（单标的） ---------- */
  const d = m.data as GlobEventData | undefined;
  if (m.actions === 'globevent' && d?.type === 'newKline') {
    const code = d.data?.s ?? d.data?.k?.symbol;
    const p = pickPrice(d.data?.k?.p, d.data?.k?.c);
    if (code && p != null) return { [toFront(code)]: p };
    return null;
  }

  /* ---------- ③ 单条老格式（兜底） ---------- */
  const single = m.data as
    | { code?: string; p?: number; price?: number; last?: number; c?: number }
    | undefined;
  if (single?.code) {
    const p = pickPrice(single.p, single.price, single.last, single.c);
    if (p != null) return { [toFront(single.code)]: p };
  }

  return null;
}

/**
 * 判断一条推送是否属于「用户消息」（而非行情）。
 *
 * 后端 `Socket::sendToUser()` 推的 `actions` 是 `sendUserMessage`；
 * 队列（`Common.php`）推的也是这个。
 */
export function isUserMessagePush(m: RawPushMessage): boolean {
  return m?.actions === 'sendUserMessage';
}

/**
 * 取出用户消息的载荷。
 *
 * `sendToUser` 的结构是 `{ actions, data: { data: <response>, type: <type> } }`
 * ⇒ 真正的消息体在 `data.data`。
 */
export function extractUserMessage(m: RawPushMessage): unknown {
  const d = m.data as { data?: unknown } | undefined;
  return d?.data ?? m.data;
}
