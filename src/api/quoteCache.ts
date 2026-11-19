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
 * ⚠️ **TTL 取 12 秒** —— 略小于轮询间隔（15s），
 *    保证轮询每一轮都能真正刷新到新数据，而不是永远命中缓存。
 */
import { safeQuotes, safeQuotesByCodes } from './market';
import type { Quote } from '../types/market';

/** 缓存有效期（毫秒）—— 略小于轮询间隔，保证每轮轮询都能刷新 */
const TTL_MS = 12_000;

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

  const p = (codes && codes.length ? safeQuotesByCodes(market, codes) : safeQuotes(market))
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
