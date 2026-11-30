/**
 * 行情请求**共享缓存 + 去重**层
 *
 * ⚠️ **2026-11-19 P0 性能修复** —— 「首屏慢 / 看不到数据」
 *
 * ## 问题（实测数据）
 *
 * 后端 `GET /market/quotes` **极慢**（同一台机器直连，重复实测）：
 *
 * | 请求 | 耗时 |
 * |---|---|
 * | `?market=CN`（200 条） | 3.7s ~ 14.9s |
 * | `?market=HK`（200 条） | 7.6s ~ **28.8s** |
 * | `?market=US`（200 条） | 8.4s ~ 23.7s |
 * | `?codes=sh600519,sz000858,hk00700,usTSLA`（4 条） | **91ms** |
 * | `?codes=` 6 条指数 | **133ms** |
 * | `?codes=` 2 条 | 122ms |
 *
 * ⚠️ 前端超时是 **15s** ⇒ HK/US 经常被 `AbortController` 直接掐断
 * ⇒ `safeQuotes()` catch 掉返回空数组 ⇒ **页面永远空白**（不是报错，是静默失败）。
 *
 * ## 根因：同一份数据被请求 3~4 次
 *
 * App 启动时：
 *  1. `App.tsx` `BackendUniverseGate` → `fetchQuotes()`（全市场）
 *  2. `App.tsx` `LiveQuotesGate` 轮询 → `safeQuotes('CN'|'HK'|'US')` × 3
 *  3. `MarketScreen` → `useRemoteMarket(mkt)` + `useRemoteMarket(undefined)`
 *
 * ⇒ 首屏并发 **5~6 个** 79KB 的慢请求 ⇒
 *    HTTP/1.1 单连接排队 ⇒ 实测 `domContentLoaded` **9722ms**。
 *
 * ## 本模块的解法
 *
 * 1. **单飞（single-flight）** —— 同一「市场 + 代码集合」在飞行中时，
 *    后来的调用**复用同一个 Promise**，不重复发请求。
 * 2. **短 TTL 缓存** —— 缓存期内直接返回上次结果（行情快照本身变化很慢）。
 * 3. **按需精确拉取** —— 首屏只要「指数 + 自选 + 持仓」那几十个标的时，
 *    走 `codes` 参数（实测 91~133ms），**不去拉 200 条全量**。
 *
 * ⚠️ **TTL 取 5 秒**（2026-11-26 从 12 秒下调）——
 *    与轮询间隔（`REMOTE_POLL_MS = 5000`）**对齐**，
 *    保证轮询每一轮都能真正刷新到新数据，而不是命中缓存。
 *
 * ⚠️ 之前是 12 秒（配合当时 15 秒的轮询间隔）⇒ 现在轮询快了，
 *    TTL 必须同步下调，否则**一半轮次都命中缓存** ⇒ 实际刷新间隔变成 10~15 秒。
 */
import { safeQuotesByCodes, safeQuotesLight } from './market';
import type { Quote } from '../types/market';

/**
 * 缓存有效期（毫秒）
 *
 * ⚠️ **2026-11-26** —— 从 `12_000` 改为 `3000`。
 *
 * ## 为什么是 3 秒（而不是 5 秒）
 *
 * 缓存时间戳 `ts` 记的是**请求完成**的时刻，不是发起的时刻。
 * 轮询间隔 5 秒 + 请求耗时 ~600ms ⇒
 *
 * ```
 * t=0.0s  发起轮询 → t=0.6s 完成（ts = 0.6）
 * t=5.0s  下一轮轮询 → Date.now() - ts = 4.4s
 *          ⇒ TTL 若为 5s：4.4 < 5.0 ⇒ **命中缓存** ⇒ 拿到 4.4 秒前的旧数据
 * t=10.0s 再下一轮 ⇒ 9.4 > 5.0 ⇒ 才真正发请求
 * ```
 *
 * ⇒ TTL 若与轮询间隔相等，**每两轮才真正刷新一次** ⇒ 实际间隔 10 秒 ⇒ 用户仍然觉得「不动」。
 *
 * ⇒ TTL 必须**显著小于**轮询间隔 ⇒ 取 **3 秒** ⇒ 每轮轮询都真正发请求。
 *
 * 12 秒是配合当时 15 秒轮询的旧值，轮询提速后必须同步下调。
 */
const TTL_MS = 3_000;

/** 单条缓存项 */
interface CacheEntry {
  /** 上次成功的时间戳（0 = 从未成功） */
  ts: number;
  /** 上次结果 */
  list: Quote[];
  /** 飞行中的请求（用于单飞去重） */
  inflight: Promise<Quote[]> | null;
}

/** key = `${market ?? 'ALL'}::${codesKey}` */
const cache = new Map<string, CacheEntry>();

/** 取缓存项 */
function entry(key: string): CacheEntry {
  let e = cache.get(key);
  if (!e) {
    e = { ts: 0, list: [], inflight: null };
    cache.set(key, e);
  }
  return e;
}

/**
 * 构造缓存 key。
 *
 * ⚠️ **代码集合要排序** —— 否则 `[a,b]` 与 `[b,a]` 会算成两个 key，
 *    去重就失效了。
 */
function makeKey(market: string | undefined, codes?: string[]): string {
  if (!codes || !codes.length) return market ?? 'ALL';
  return `${market ?? 'ALL'}::${[...codes].sort().join(',')}`;
}

/**
   * 共享缓存版行情拉取。
 *
 * @param market 市场；`undefined` = 全部
 * @param codes  指定代码（**前端纯代码**）；传了则只拉这几只
 * @param force  跳过缓存（手动下拉刷新用）
 *
 * ⚠️⚠️ **2026-11-29** —— **全市场（不带 `codes`）走 `light=1`**：
 *    后端只返回列表页必要字段 ⇒ 体积减少约 70%（7.3MB → 2.2MB）。
 *    带 `codes` 时**必须**走全字段（详情页要市值 / 主动买卖）。
 *
 * ⭐⭐⭐ **2026-11-30 P0** —— **`enrich=0`（不触发腾讯爬取）**。
 *
 * ## 为什么
 *
 * 后端 `enrich=1`（默认）会**同步爬腾讯**（每标的 120ms 间隔）
 * ⇒ **阻塞 uvicorn 事件循环** ⇒ 实测 `GET /health`（纯内存接口）
 *    都要 **33.9 秒** ⇒ 所有接口排队 ⇒ 前端轮询持续触发 ⇒ 恶性循环。
 *
 * ⇒ 轮询 / 列表 / 快照一律 **`enrich=0`**（只读 Redis 缓存，< 100ms）。
 * ⇒ 只有**详情页**（`fetchQuotes` 的 `enrich=1`）才需要增强字段。
 */
export async function fetchQuotesShared(
  market?: 'CN' | 'HK' | 'US',
  codes?: string[],
  force = false,
): Promise<Quote[]> {
  const key = makeKey(market, codes);
  const e = entry(key);

  /** 缓存命中且未过期 ⇒ 直接返回 */
  const fresh = e.ts > 0 && Date.now() - e.ts < TTL_MS;
  if (fresh && !force) return e.list;

  /** 已有飞行中的请求 ⇒ 复用（单飞） */
  if (e.inflight) return e.inflight;

  const p = (
    codes && codes.length ? safeQuotesByCodes(market, codes) : safeQuotesLight(market)
  )
    .then((list) => {
      e.list = list ?? [];
      e.ts = Date.now();
      return e.list;
    })
    .catch(() => {
      /**
       * ⚠️ **失败时保留上次的结果** ——
       * 后端 15s 超时会让 `safeQuotes` 返回空数组，
       * 若直接覆盖缓存 ⇒ 一次抖动就把页面清空。
       * ⇒ 失败不清缓存，返回上次的结果（没有则空）。
       */
      return e.list;
    })
    .finally(() => {
      e.inflight = null;
    });

  e.inflight = p;
  return p;
}

/**
 * 清除全部缓存（登出 / 手动刷新时用）。
 */
export function clearQuotesCache(): void {
  cache.clear();
}
