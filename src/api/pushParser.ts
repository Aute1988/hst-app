/**
 * ⭐ **行情推送解析** —— 把后端 Socket 推送翻译成「代码 → 行情」映射。
 *
 * ## 后端实际推送格式（⭐ 2026-11-26 全量实测复核）
 *
 * 后端一共会推 3 种 `actions`，前端都要能认。
 *
 * ### ① `globevent` —— 单标的 K 线（**主力通道**，按 symbol 分组推送）
 *
 * ⭐⭐ **2026-11-26 实测**：真正的**实时价格**在这里，且**秒级推送**
 *    （实测 30 秒内 144 条，个股每 3~5 秒一条，指数同频）。
 *
 * ```json
 * { "actions": "globevent",
 *   "data": { "type": "newKline",
 *             "data": { "s": "sh600017",
 *                       "k": { "type": "kline",
 *                              "data": { "name": "日照港",
 *                                        "price": 2.63,
 *                                        "pre_close": 2.61,
 *                                        "change": 0.02,
 *                                        "change_percent": 0.77,
 *                                        "ktime": "14:38:34" } } } } }
 * ```
 *
 * ⚠️⚠️ **价格路径是 `data.data.k.data.price`** —— 不是 `data.data.k.p`！
 *    （`k` 下面还有一层 `type: 'kline' | 'depth'` + `data`。）
 *
 * ⚠️ **`k.type === 'depth'`（五档盘口）没有价格** ⇒ 必须跳过。
 *
 * ⚠️ **`pre_close`（昨收）可靠**（实测与 `/market/quotes` 的 `prev` 完全一致）
 *    ⇒ 用它算涨跌幅最准（`(price - pre_close) / pre_close`）。
 *
 * ⚠️⚠️ **`t`（unix 秒）是「数据时刻」** —— **必须用它判断推送是否过期**！
 *    实测（2026-11-26 15:22）：后端推的 `sh000300` 是 `p=3883.24, t=14:12`，
 *    而 `/market/indices` 同刻返回 `p=3896.05`（`t=14:53`）⇒
 *    **后端指数推送带的是自己的旧缓存** ⇒ 不看 `t` 就会用旧价盖掉新价
 *    ⇒ 页面在两个值之间来回跳。
 *
 * ### ② `klineZfb` —— 涨跌幅榜（**全组广播**）
 *
 * ```json
 * { "actions": "klineZfb",
 *   "data": [ { "symbol": "sh000300",
 *               "change": 3882.76,
 *               "type": "sina",
 *               "latest_kline": null,
 *               "cury": { "title": "沪深300", "name": "000300.SH" } } ] }
 * ```
 *
 * ⚠️⚠️ **2026-11-26 实测 —— `latest_kline` 恒为 `null`** ⇒ 拿不到价格。
 *    ⚠️ **绝不能把 `raw.change` 当价格用** —— 实测它等于
 *    `/market/indices` 里那个**坏掉的 `change` 字段**
 *    （CN 指数 `SH change=3469.65`，而真实价是 `3471.42`）
 *    ⇒ 拿来当价格会让指数显示成错误的点位。
 *    ⇒ 这里**跳过没有 `latest_kline` 的条目**（指数改由 ① 的 `globevent` 提供）。
 *
 * ### ③ `sendUserMessage` —— 用户定向消息（**不是行情**）
 *
 * ```json
 * { "actions": "sendUserMessage", "data": { "data": {...}, "type": "xxx" } }
 * ```
 *
 * ⇒ 交给消息中心处理（见 `src/screens/MessagesScreen.tsx`）。
 *
 * ## ⚠️ 为什么之前推送「通了但价格不动」（2026-11-26 定位）
 *
 * 旧实现取 `data.data.k.p` / `data.data.k.c` ⇒
 * 后端真实结构是 `data.data.k.data.price` ⇒ **取到 `undefined`**
 * ⇒ **一条都写不进价格表** ⇒
 * 页面只能靠 HTTP 轮询更新 ⇒
 * 而 HTTP 快照**后端有 ~30 秒缓存**（实测 2.5 分钟只变一次）⇒
 * ⇒ 用户看到「指数和涨跌幅半天不动」。
 *
 * ⇒ 现在：① 解析路径修正；② HTTP 轮询**保留**（兜底），两条通道并存。
 */
import {
  toFrontDisambiguated,
  isIndexCode,
  indexFrontOf,
  canonicalIndexBack,
} from '../api/codeAdapter';

/**
 * ⭐⭐⭐ **2026-11-28 修复（P0）—— 推送里的「同码不同物」消歧**。
 *
 * ## 症状
 * 上证指数卡片显示 **「做空标普 500 ETF - ProShares」**，价格在
 * `3606.49`（上证指数）与 `34.01`（ETF）之间来回跳。
 *
 * ## 根因
 * 老后端（`api.hoor8.cn`）的美股代码是**裸大写**（`SH` = 做空标普500 ETF），
 * 而 A 股指数的纯代码**也是 `SH`**（上证指数）
 * ⇒ **同一个字符串 `SH` 在推送里有两种完全不同的含义**。
 *
 * ## 修法
 * 推送里**带 `name`**（`k.data.name`）⇒ 用名字消歧
 * （见 `codeAdapter.ts` 的 `toFrontDisambiguated`）。
 *
 * ⚠️ 这是**第二道防线** —— 第一道是 `useLiveQuotes.ts` 的
 *    「指数位不接受个股/ETF 价格」保护。
 */

/**
 * 推送代码 → 前端纯代码（**带消歧**）。
 *
 * @param backCode 后端推送里的代码
 * @param name     推送里的名称（可能为空）
 */
function toFrontSafe(backCode: string, name?: string): string {
  return toFrontDisambiguated(backCode, name);
}

/**
 * ⭐⭐⭐ **2026-11-30 P0（方案 B）** —— 构造一条推送行情。
 *
 * ## 为什么统一走这里
 *
 * 指数的实时价要写进 **`indexPrices`（后端码做键）**
 * ⇒ 必须在解析阶段就**保留后端码**（`backCode`）
 * ⇒ 否则 `sh000001` 被转成 `SH` 后就再也找不回后端码了。
 *
 * ## 判定「是指数」
 *
 * - 后端码能被 `indexFrontOf()` 映射到前端指数码（`sh000001` → `SH`）
 * - 或前端码本身 `isIndexCode()`（`SH` / `DJI`）
 *
 * ⚠️ ETF（`usSH` / `gb_sh`）**映射不到**指数码 ⇒ 不会误判。
 */
function makeQuote(
  backCode: string,
  name: string | undefined,
  p: number,
  prev?: number,
  t?: number,
): PushQuote {
  const front = toFrontSafe(backCode, name);
  /**
   * ⭐ **后端码 → 前端码**的权威映射命中 ⇒ 一定是指数。
   *
   * ⚠️ `indexFrontOf` 只覆盖**已知指数后端码** ⇒ ETF 不受影响。
   */
  const idxFront = indexFrontOf(backCode);
  if (idxFront || isIndexCode(front)) {
    /** ⭐ **规范化** ⇒ 与 HTTP 快照写进**同一把键** */
    return { p, prev, t, backCode: canonicalIndexBack(backCode) };
  }
  return { p, prev, t };
}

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

/** 单个标的的推送行情 */
export interface PushQuote {
  /** 最新价 */
  p: number;
  /** 昨收（可靠 ⇒ 用来算涨跌幅） */
  prev?: number;
  /**
   * ⭐⭐ **2026-11-26** —— **数据时刻**（unix 秒，来自推送的 `t` 字段）。
   *
   * ⚠️ 后端**指数推送带的是自己的旧缓存**（实测 `sh000300` 推 `t=14:12`，
   *    而 `/market/indices` 同刻是 `t=14:53`）⇒
   * 必须用它判断「这条推送是不是已经过期」⇒ 过期的**直接丢弃**。
   */
  t?: number;
  /**
   * ⭐⭐⭐ **2026-11-30 P0（方案 B）** —— **后端原始代码**。
   *
   * ⚠️ `key` 是**前端纯码**（`SH`）⇒ 丢了后端码
   *    ⇒ 就没法往 `indexPrices`（**后端码**做键）里写
   *    ⇒ 指数走不了 WS 实时推送。
   *
   * ⇒ 只有**指数**才需要（个股仍用前端纯码）。
   */
  backCode?: string;
}

/** `klineZfb` 单条 */
interface KlineZfbItem {
  symbol?: string;
  type?: string;
  latest_kline?: { p?: number; c?: number; close?: number; v?: number; t?: number } | null;
  p?: number;
  /**
   * ⚠️⚠️ **2026-11-26 实测 —— CN 指数场景下这是后端那个「坏掉的 `change`」**
   *   （实测 `SH change = 3469.65`，而真实价是 `3471.42`）
   *   ⇒ **不能当价格用**（否则指数点位显示错误）。
   */
  change?: number;
  /** ⚠️ **2026-11-28** —— 名称（用于「同码不同物」消歧） */
  name?: string;
  /** 备用：有些推送把代码放在 cury.name */
  cury?: { name?: string; title?: string };
}

/** `globevent` 的 `k` 层 */
interface GlobEventK {
  type?: 'kline' | 'depth' | string;
  symbol?: string;
  p?: number;
  c?: number;
  data?: {
    price?: number;
    p?: number;
    c?: number;
    last?: number;
    pre_close?: number;
    prev?: number;
    change?: number;
    change_percent?: number;
    change_amount?: number;
    symbol?: string;
    code?: string;
    /**
     * ⭐⭐⭐ **2026-11-28** —— **名称**（用于「同码不同物」消歧）。
     *
     * ⚠️ 老后端的美股代码是**裸大写**（`SH` = 做空标普500 ETF），
     *    而 A 股指数纯代码**也是 `SH`** ⇒ 靠 `name` 区分。
     */
    name?: string;
    /**
     * ⭐⭐ **2026-11-26** —— **数据时刻**（unix 秒）。
     *
     * ⚠️ 这是判断「推送是否过期」的**唯一可靠依据**
     *    （后端指数推送会带旧缓存值）。
     */
    t?: number;
    ktime?: string;
  };
}

/** `globevent` 结构 */
interface GlobEventData {
  type?: string;
  data?: { s?: string; k?: GlobEventK };
}

/**
 * ⭐⭐⭐ **批量推送结构**（2026-11-30）—— `globevent_batch`
 *
 * ## 为什么
 *
 * 开盘时后端每 5 秒产生 **2441 条**变化 ⇒ 旧协议每条单独一帧
 * ⇒ 客户端要 parse 2441 个 JSON 帧
 * ⇒ 而 `setLiveQuotes()` **每收到一条就 `emit()` 一次**
 * ⇒ **2441 次全量重渲染 / 5 秒** ⇒ **App 整体卡死**。
 *
 * ## 新协议
 *
 * ```json
 * { "actions": "globevent_batch",
 *   "data": { "type": "newKline",
 *             "list": [ { "type": "newKline",
 *                         "data": { "s": "sh600519", "k": { "type": "kline", "data": {...} } } },
 *                       ... ] } }
 * ```
 *
 * ⇒ 客户端 **parse 1 次** ⇒ `setLiveQuotes()` 只 `emit()` 1 次。
 */
interface GlobEventBatchData {
  type?: string;
  list?: Array<{ type?: string; data?: { s?: string; k?: GlobEventK } }>;
}

/** 从候选值里挑一个合法价格 */
function pickPrice(...vals: (number | undefined)[]): number | null {
  for (const v of vals) {
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v;
  }
  return null;
}

/** 从候选值里挑一个合法昨收 */
function pickPrev(...vals: (number | undefined)[]): number | undefined {
  for (const v of vals) {
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v;
  }
  return undefined;
}

/**
 * ⭐ **解析一条推送 → 行情映射**（价格 + 昨收）。
 *
 * @param m 原始推送消息
 * @returns `前端纯代码 → { p, prev? }`；没有行情时返回 `null`
 */
export function parsePushQuotes(m: RawPushMessage): Record<string, PushQuote> | null {
  /* ---------- ⓿ `globevent_batch`（**批量**，2026-11-30）---------- */
  /**
   * ⭐⭐⭐ **必须放在最前面** —— 批量帧里每一项都是 `newKline` 结构
   *    ⇒ 不先处理的话会被下面的「单条 `globevent`」分支误判。
   */
  if (m.actions === 'globevent_batch') {
    const bd = m.data as GlobEventBatchData | undefined;
    const list = bd?.list;
    if (!Array.isArray(list) || !list.length) return null;
    const map: Record<string, PushQuote> = {};
    for (const item of list) {
      const code = item?.data?.s;
      const kd = item?.data?.k?.data;
      if (!code) continue;
      const p = pickPrice(kd?.price, kd?.p, kd?.c, kd?.last);
      if (p == null) continue;
      const prev = pickPrev(kd?.pre_close, kd?.prev);
      const t = typeof kd?.t === 'number' && Number.isFinite(kd.t) ? kd.t : undefined;
      const q = makeQuote(code, kd?.name, p, prev, t);
      map[toFrontSafe(code, kd?.name)] = q;
    }
    return Object.keys(map).length ? map : null;
  }

  /* ---------- ① `globevent`（单标的，**主力通道**） ---------- */
  const d = m.data as GlobEventData | undefined;
  if (m.actions === 'globevent' && d?.type === 'newKline') {
    const code = d.data?.s ?? d.data?.k?.symbol;
    const kd = d.data?.k?.data;
    /**
     * ⚠️⚠️ **2026-11-26** —— 价格在 `k.data.price`（不是 `k.p`）。
     *
     * ⚠️ **`k.type === 'depth'`（五档盘口）没有价格** ⇒ 会被 `pickPrice` 挡掉。
     */
    const p = pickPrice(kd?.price, kd?.p, kd?.c, kd?.last, d.data?.k?.p, d.data?.k?.c);
    if (!code || p == null) return null;
    const prev = pickPrev(kd?.pre_close, kd?.prev);
    const t = typeof kd?.t === 'number' && Number.isFinite(kd.t) ? kd.t : undefined;
    /** ⚠️ 用 `name` 消歧（防 ETF 与指数同码） */
    return { [toFrontSafe(code, kd?.name)]: makeQuote(code, kd?.name, p, prev, t) };
  }

  /* ---------- ② `klineZfb`（数组） ---------- */
  if (Array.isArray(m.data)) {
    const map: Record<string, PushQuote> = {};
    for (const raw of m.data as KlineZfbItem[]) {
      const code = raw?.symbol ?? raw?.cury?.name;
      if (!code) continue;
      /**
       * ⚠️ **2026-11-26** —— `latest_kline` 实测恒为 `null`（指数场景）
       *    ⇒ 拿不到可靠价格 ⇒ **跳过**。
       *
       * ⚠️ `raw.change` **不是价格**（CN 指数下它是后端的坏字段）
       *    ⇒ 绝不能拿来当价格。
       *
       * ⇒ 只有 `latest_kline` 有值（个股场景）时才取价。
       */
      const lk = raw?.latest_kline;
      if (!lk) continue;
      const p = pickPrice(lk.p, lk.c, lk.close);
      if (p == null) continue;
      /** ⚠️ 用 `name` 消歧（防 ETF 与指数同码） */
      const nm = raw?.cury?.name ?? raw?.name;
      map[toFrontSafe(code, nm)] = makeQuote(code, nm, p);
    }
    return Object.keys(map).length ? map : null;
  }

  /* ---------- ③ 单条老格式（兜底） ---------- */
  const single = m.data as
    | { code?: string; p?: number; price?: number; last?: number; c?: number; name?: string }
    | undefined;
  if (single?.code) {
    const p = pickPrice(single.p, single.price, single.last, single.c);
    if (p != null) return { [toFrontSafe(single.code, single.name)]: makeQuote(single.code, single.name, p) };
  }

  return null;
}

/**
 * 解析一条推送消息 → 价格映射（只含价格）。
 *
 * @deprecated 建议用 `parsePushQuotes()`（能同时拿到昨收，涨跌幅更准）。
 */
export function parsePushPrices(m: RawPushMessage): Record<string, number> | null {
  const q = parsePushQuotes(m);
  if (!q) return null;
  const out: Record<string, number> = {};
  for (const [code, v] of Object.entries(q)) out[code] = v.p;
  return Object.keys(out).length ? out : null;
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
