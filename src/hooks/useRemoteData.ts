/**
 * 远程数据 Hook —— 页面接入后端数据的统一入口
 *
 * ## 用法
 *
 * ```tsx
 * const { loading, refresh } = useRemoteMarket('CN');
 * ```
 *
 * 拉到的数据会**写入静态行情表**（`src/api/remoteCache.ts`），
 * 页面里原有的 `QUOTES[code]` / `findQuote(code)` **无需改动**即拿到真实数据。
 *
 * ## ⚠️ 关于 `react-hooks/set-state-in-effect`
 *
 * 所有 Hook 都遵循同一模式：
 * - `useEffect` 里**只发起请求**，不在 effect body 里同步 `setState`；
 * - `setState` 一律放在 Promise 回调（`.then` / `.catch`）中；
 * - `loading` 初值为 `true`，请求结束后置 `false`。
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import * as api from '../api';
import { useAppStore } from '../store/useAppStore';
import {
  applyRemoteQuotes,
  applyRemoteRates,
  applyRemotePositions,
  applyRemoteWallet,
  applySettleRules,
} from '../api/remoteCache';
import {
  getBackendCodes,
  getBackendStockCodes,
  hasBackendCodes,
  registerBackendCodes,
  subscribeUniverse,
  getUniverseVersion,
} from '../data/backendUniverse';
import { subscribeFunds, getFundsVersion } from '../data/funds';
import { toMs, normalizeDigits } from '../utils/format';
import { isAuditMode } from '../utils/audit';
import { waitForToken } from '../api/tokenReady';
import { toIndexCnName } from '../api/codeAdapter';
import { setIndexQuote } from './useLiveQuotes';
import { fetchQuotesShared } from '../api/quoteCache';
import { afterFirstFrame } from '../utils/afterFirstFrame';
import { applyRemoteTradeTime } from '../api/tradeTimeCache';
import { onOrderChanged } from '../api/orderEventBus';
import type { MarketKey, Quote } from '../types/market';

/**
 * ⚠️ **审计模式守卫** —— `?audit=1` 时不拉远程数据。
 *
 * 原因：`remoteCache` 会把后端行情**原地覆盖**静态行情表，
 * 而静态表比原型多（mock 补充标的）⇒ 叠加后与原型完全对不上，
 * 导致 1:1 审计失真（表现为「RN 多出几十行股票」）。
 */
const AUDIT = isAuditMode();

/** 取错误文案 */
function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : '加载失败';
}

/**
 * ⭐ **2026-11-26** —— **指数刷新间隔（毫秒）**。
 *
 * ⚠️ 与 `useLiveQuotes.ts` 的 `REMOTE_POLL_MS`（5000）**保持一致**，
 *    让「指数」和「个股」在同一节奏上刷新 ⇒ 页面数字不会「一半动一半不动」。
 *
 * 📊 实测 `GET /market/indices` 只需 **78 ~ 96ms**（11 个指数）
 *    ⇒ 5 秒一次几乎无负载。
 */
const INDICES_POLL_MS = 5000;

/* ------------------------------------------------------------------ *
 * 资金版本号
 * ------------------------------------------------------------------ */

/**
 * ⚠️ **资金数据版本号**（2026-11-12）。
 *
 * `applyRemoteWallet()` / `applyRemotePositions()` / `applyRemoteRates()`
 * 会**原地改写** `WALLET` / `HOLDINGS` / `FXR`，
 * 但组件的 `useMemo` 若只依赖 `[cur]` 等不随资金变化的量，
 * ⇒ 后端资金到达后 **memo 不重算** ⇒ 页面仍显示旧（空）数据。
 *
 * ```ts
 * const v = useFundsVersion();
 * const rows = useMemo(() => ..., [cur, v]);
 * ```
 */
export function useFundsVersion(): number {
  return useSyncExternalStore(subscribeFunds, getFundsVersion, getFundsVersion);
}

/* ------------------------------------------------------------------ *
 * 行情
 * ------------------------------------------------------------------ */

export interface RemoteMarketState {
  loading: boolean;
  error: string | null;
  /** 已覆盖的标的数 */
  count: number;
  /**
   * ⚠️ **后端返回的行情列表**（2026-11-12 新增）。
   *
   * 用于让「交易大厅 / 榜单 / 选股器」等列表页的**标的清单**
   * 直接来自后端，而不是静态表（静态表含 mock 假标的）。
   */
  list: Quote[];
  refresh: () => Promise<void>;
}
/**
 * 拉取某个市场的行情并写入静态表。
 *
 * @param market 市场；`undefined` = 全部
 * @param codes  指定代码（**前端纯代码**）；传了则**只拉这几只**
 *               （⚠️ 实测带 `codes` 时后端 4 条只要 91ms，不带要 3.7~28.8 秒）
 *
 * ⚠️ **2026-11-19 P0 性能** —— 走**共享缓存 + 单飞去重**（`api/quoteCache.ts`）。
 *
 * ## 为什么
 *
 * 改动前，同一份行情会被请求 **3~4 次**：
 *   1. `App.tsx` `BackendUniverseGate` → `fetchQuotes()`
 *   2. `App.tsx` `LiveQuotesGate` 轮询 → CN / HK / US 各一次
 *   3. `MarketScreen` → `useRemoteMarket(mkt)` + `useRemoteMarket(undefined)`
 *
 * ⇒ 首屏并发 5~6 个 79KB 慢请求，HTTP/1.1 单连接排队
 * ⇒ 实测 `domContentLoaded` **9722ms**，且 HK/US 常被 15s 超时掐断
 * ⇒ `safeQuotes` catch 掉返回空数组 ⇒ **页面空白**。
 *
 * ⇒ 现在：飞行中的请求被复用 + 12s 短缓存 ⇒ 首屏只发 **1 次**。
 */
export function useRemoteMarket(
  market?: MarketKey,
  codes?: string[],
): RemoteMarketState {
  /**
   * ⚠️ **2026-11-28 P0** —— 「只要刷新能力」时**首屏不拉全量**。
   *
   * `useRemoteMarket(undefined, undefined)` = 「拉**全部**市场全量」
   * ⇒ 后端返回 **3+ MB** JSON（CN 5581 + HK + US）⇒ 首屏光传输就要十几秒。
   *
   * ⇒ 调用方若**只是要一个 `refresh()`**（下拉刷新），
   *    挂载时**什么都不拉** ⇒ 只在下拉刷新时才拉。
   */
  const onlyRefreshInit = !codes?.length && market === undefined;

  const [loading, setLoading] = useState(!onlyRefreshInit);
  const [error, setError] = useState<string | null>(null);
  const [count, setCount] = useState(0);
  const [list, setList] = useState<Quote[]>([]);
  const alive = useRef(true);

  /** ⚠️ **代码集合要排序**才能作为稳定的依赖 / 缓存 key */
  const codesKey = codes?.length ? [...codes].sort().join(',') : '';

  /**
   * ⭐⭐⭐ **2026-11-28 P0 性能 —— 「只要刷新能力」时**不拉全量**。
   *
   * ## 问题
   *
   * `useRemoteMarket(undefined, undefined)` = 「拉**全部**市场全量」
   * ⇒ 后端返回 **3+ MB** JSON（CN 5581 + HK + US）。
   *
   * ⚠️ **实测（浏览器 performance API，首页首屏）**：
   * ```
   * /market/quotes?market=CN   → 2.02 MB
   * /market/quotes?market=HK   → ~0.6 MB
   * /market/quotes?market=US   → ~1.0 MB
   * /market/quotes（无参）      → ~3.5 MB   ← 完全重复！
   * ```
   * ⇒ 首屏下载 **6+ MB** ⇒ 光传输就要十几秒。
   *
   * ## 修法
   *
   * 调用方若**只是要一个 `refresh()`**（下拉刷新），
   * **根本不需要全量列表** ⇒ 改用 `refreshQuotesFor()`（见 `api/market.ts`），
   * 只强制刷新**当前可见市场**的缓存，不下载全量。
   *
   * ⚠️ 保留本 Hook 的行为不变 —— 真正要 `list` 的页面（交易大厅）
   *    仍然需要全量清单。
   */
  const onlyRefresh = onlyRefreshInit;

  /** 只负责请求，不 setState */
  const load = useCallback(
    () =>
      AUDIT
        ? Promise.resolve({ count: 0, list: [] as Quote[] })
        : fetchQuotesShared(market, codes?.length ? codes : undefined).then((l) => ({
            count: applyRemoteQuotes(l ?? []),
            list: l ?? [],
          })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [market, codesKey],
  );

  useEffect(() => {
    alive.current = true;
    /**
     * ⚠️ **2026-11-28 P0** —— 「只要刷新」模式**首屏不拉全量**。
     *
     * 挂载时**什么都不拉**（列表由别的接口喂）⇒ 首屏省掉 3.5 MB。
     * ⇒ 只在用户**下拉刷新**时才真正拉（见 `refresh`）。
     *
     * ⚠️ `loading` 的初值直接按 `onlyRefresh` 给（**不在 effect 里 setState**，
     *    否则触发 `react-hooks/set-state-in-effect` 规则）。
     */
    if (onlyRefresh) {
      return () => {
        alive.current = false;
      };
    }
    load().then(
      (r) => {
        if (!alive.current) return;
        setCount(r.count);
        setList(r.list);
        setLoading(false);
      },
      (e) => {
        if (!alive.current) return;
        setError(errMsg(e));
        setLoading(false);
      },
    );
    return () => {
      alive.current = false;
    };
  }, [load, onlyRefresh]);

  /** 手动刷新（下拉刷新）—— **强制绕过缓存** */
  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const l = AUDIT
        ? []
        : await fetchQuotesShared(market, codes?.length ? codes : undefined, true);
      const r = { count: applyRemoteQuotes(l ?? []), list: l ?? [] };
      setCount(r.count);
      setList(r.list);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [market, codesKey]);

  return { loading, error, count, list, refresh };
}

/* ------------------------------------------------------------------ *
 * ⭐⭐⭐ **分页行情**（2026-12-01 P0）—— 列表页只取首屏
 * ------------------------------------------------------------------ */

/** 分页每页条数 */
export const QUOTE_PAGE_SIZE = 50;

export interface RemotePagedMarketState {
  loading: boolean;
  error: string | null;
  /** 已加载的行情（累积所有已加载页） */
  list: Quote[];
  /** 该市场总条数（后端 `total`） */
  total: number;
  /** 是否还有下一页 */
  hasMore: boolean;
  /** 正在加载下一页 */
  loadingMore: boolean;
  /** 加载下一页 */
  loadMore: () => Promise<void>;
  /** 重新从第一页开始（下拉刷新） */
  refresh: () => Promise<void>;
}

/**
 * ⭐⭐⭐ **分页拉取某市场的行情**（2026-12-01 P0）。
 *
 * ## 为什么
 *
 * 交易大厅用 `FlatList`（虚拟化）⇒ **首屏只渲染 ~30 行**，
 * 但之前要**下载整个市场**：
 *
 * | | 之前 | 现在 |
 * |---|---|---|
 * | CN | 5581 条 / 727 KB / 440 ms | **50 条 / 6.6 KB / 264 ms** |
 * | US | 12444 条 / 1790 KB / 1143 ms | **50 条 / ~8 KB** |
 *
 * ## 怎么用
 *
 * ```tsx
 * const { list, total, hasMore, loadMore } = useRemoteMarketPaged('CN');
 * ```
 *
 * ⚠️ **排序的代价**：后端分页是**按代码顺序**切的，
 *    而交易大厅要**按涨跌幅排序** ⇒ 排序只在**已加载的那几页**内生效。
 *    ⇒ 用户需要看全量排名时，走 `/market/rank`（后端已支持全量排序）。
 */
export function useRemoteMarketPaged(
  market: MarketKey,
  pageSize: number = QUOTE_PAGE_SIZE,
): RemotePagedMarketState {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [list, setList] = useState<Quote[]>([]);
  const [total, setTotal] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const alive = useRef(true);
  /** 已加载的条数（= 下一页的 offset） */
  const loadedRef = useRef(0);
  /** 防止并发加载 */
  const busyRef = useRef(false);

  const fetchPage = useCallback(
    async (offset: number): Promise<{ list: Quote[]; total: number }> => {
      const data = await api.market.fetchQuotesPage(market, offset, pageSize);
      return data;
    },
    [market, pageSize],
  );

  /**
   * 下拉刷新 —— 回到第一页。
   *
   * ⚠️ `setLoading(true)` 放在 Promise 之前（不在 effect body 里）⇒ lint 通过。
   */
  const refresh = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setLoading(true);
    setError(null);
    /** ⭐⭐⭐ **2026-12-01** —— 刷新回第一页 ⇒ 重置游标 */
    loadedRef.current = 0;
    try {
      const r = await fetchPage(0);
      if (!alive.current) return;
      applyRemoteQuotes(r.list);
      setList(r.list);
      setTotal(r.total);
      loadedRef.current = r.list.length;
    } catch (e) {
      if (!alive.current) return;
      setError(errMsg(e));
    } finally {
      busyRef.current = false;
      if (alive.current) setLoading(false);
    }
  }, [fetchPage]);

  useEffect(() => {
    alive.current = true;
    /**
     * ⚠️ **不在 effect body 里同步 setState** ⇒
     *    `loadFirst` 里的 `setLoading(true)` 会触发 `react-hooks/set-state-in-effect` 规则。
     *
     * ⇒ 与本文件其他 Hook 一致：把 `setLoading` 挪进 Promise 回调。
     */
    void (async () => {
      try {
        const r = await fetchPage(0);
        if (!alive.current) return;
        applyRemoteQuotes(r.list);
        setList(r.list);
        setTotal(r.total);
        loadedRef.current = r.list.length;
      } catch (e) {
        if (!alive.current) return;
        setError(errMsg(e));
      } finally {
        busyRef.current = false;
        if (alive.current) setLoading(false);
      }
    })();
    return () => {
      alive.current = false;
    };
  }, [fetchPage]);

  /** 加载下一页 */
  const loadMore = useCallback(async () => {
    if (busyRef.current || loadingMore) return;
    const offset = loadedRef.current;
    /** 已经拿完 ⇒ 不再请求 */
    if (offset > 0 && offset >= total) return;
    busyRef.current = true;
    setLoadingMore(true);
    try {
      const r = await fetchPage(offset);
      if (!alive.current) return;
      applyRemoteQuotes(r.list);
      setList((prev) => {
        /** 去重**（后端分页边界可能重复） */
        const seen = new Set(prev.map((q) => q.code));
        const merged = [...prev];
        r.list.forEach((q) => {
          if (!seen.has(q.code)) {
            seen.add(q.code);
            merged.push(q);
          }
        });
        return merged;
      });
      if (r.total) setTotal(r.total);
      loadedRef.current = offset + r.list.length;
    } catch (e) {
      if (!alive.current) return;
      setError(errMsg(e));
    } finally {
      busyRef.current = false;
      if (alive.current) setLoadingMore(false);
    }
  }, [fetchPage, loadingMore, total]);

  const hasMore = list.length < total;

  return { loading, error, list, total, hasMore, loadingMore, loadMore, refresh };
}

/* ------------------------------------------------------------------ *
 * 交易时段
 * ------------------------------------------------------------------ */

export interface RemoteTradeTimeState {
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

/** 交易时段刷新间隔（毫秒）—— 10 分钟 */
const TRADE_TIME_REFRESH_MS = 10 * 60 * 1000;

/**
 * ⭐⭐ **2026-11-18** —— **拉取后端交易时段**（`GET /config/trade-time`，无参）。
 *
 * ## 为什么需要
 *
 * 之前 `src/utils/marketSession.ts` 的交易时段 + 节假日**全是前端写死**的
 * ⇒ 调休 / 临时休市必然算错，跨年后失效。
 *
 * ## 用法
 *
 * 在**应用根部**（或任一常驻页面）调用一次即可 ——
 * 数据写入 `src/api/tradeTimeCache.ts`，全站 `getMarketSession()` 自动生效：
 *
 * ```tsx
 * useRemoteTradeTime();
 * ```
 *
 * ⚠️ 拉取失败**不报错到 UI**（静默降级到前端兜底时段）。
 */
export function useRemoteTradeTime(): RemoteTradeTimeState {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);

  const load = useCallback(
    () =>
      AUDIT
        ? Promise.resolve()
        : api.content
            .fetchTradeTime()
            .then((d) => {
              applyRemoteTradeTime(d);
            }),
    [],
  );

  useEffect(() => {
    alive.current = true;
    load().then(
      () => {
        if (!alive.current) return;
        setLoading(false);
      },
      (e) => {
        if (!alive.current) return;
        setError(errMsg(e));
        setLoading(false);
      },
    );
    return () => {
      alive.current = false;
    };
  }, [load]);

  /**
   * ⭐⭐ **2026-11-18** —— **定时刷新**（后端时段是「当天」的）。
   *
   * ## 为什么必须定时刷
   *
   * 后端给的 `startTs` / `endTs` / `isTradeDate` / `date` 都是**当天**的绝对时间戳
   * ⇒ 跨天后（尤其是跨交易日）**全部过期** ⇒
   * 前端若只用启动时拉的那一份 ⇒ 次日显示的时段/休市状态全是错的。
   *
   * ⇒ 每 **10 分钟**刷一次（跨天最多滞后 10 分钟，误差可接受）。
   */
  useEffect(() => {
    if (AUDIT) return;
    const id = setInterval(() => {
      if (!alive.current) return;
      load().catch(() => {
        /* 静默失败：保留上一次的时段 */
      });
    }, TRADE_TIME_REFRESH_MS);
    return () => clearInterval(id);
  }, [load]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await load();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [load]);

  return { loading, error, refresh };
}

/* ------------------------------------------------------------------ *
 * 指数
 * ------------------------------------------------------------------ */

export interface RemoteIndex {
  code: string;
  name: string;
  mkt: MarketKey;
  p: number;
  prev: number;
  d: number;
  /**
   * ⚠️ **涨跌幅 %**（2026-11-14 实测）——
   *   后端 `/market/indices` 的 `change` 是百分比（同条目另有 `change_price` 涨跌额）。
   *
   * ⚠️ 后端指数的 `prev` **也是坏的**（`p == prev`）
   *   ⇒ 指数涨跌必须走 `calcChange(p, prev, change)` 的 % 分支。
   */
  change?: number;
  /** ⚠️ **涨跌额**（后端仅美股指数填了；A/港股恒为 0） */
  change_price?: number;
  /**
   * ⭐⭐ **2026-11-28** —— **数据时刻**（Unix **秒**）。
   *
   * ⇒ 休市日用它算「快照截止日」（见 `src/utils/marketHoliday.ts`）。
   */
  t?: number;
}

/**
 * 拉取指数列表。
 *
 * ⚠️ **2026-11-12** —— 拉到后**同时登记进后端标的清单**，
 *    让列表页（交易大厅 / 榜单 / 选股器）能识别出「哪些是后端真实有的标的」。
 *
 * ⭐⭐⭐ **2026-11-26 修复 —— 指数现在会**定时刷新**了**。
 *
 * ## 原来的问题
 *
 * `useEffect` 的依赖是 `[]` ⇒ **只在组件挂载时拉一次** ⇒
 * **指数卡 / 跑马灯的涨跌幅从头到尾不变** ⇒
 * 用户反馈「指数和股票涨跌幅不会实时刷新」。
 *
 * （个股价格还能动，是因为 `LiveQuotesGate` 的全局轮询会写 `QUOTES`；
 *   但指数走的是 `/market/indices`，**不在那个轮询范围内**。）
 *
 * ## 现在的做法
 *
 * - 挂载时拉一次（拿权威**清单** + 首帧价格）
 * - 之后每 **5 秒**刷新一次价格（与 `REMOTE_POLL_MS` 对齐）
 *
 * ⚠️ **实测成本极低**：`GET /market/indices` 实测 **78 ~ 96ms**（11 个指数），
 *    比拉全量行情（300 条 / 174~280ms）还快。
 */
/**
 * ⭐⭐⭐ **2026-11-26 修复 —— 指数现在会**定时刷新**了**。
 *
 * ## 原来的问题
 *
 * `useEffect` 的依赖是 `[]` ⇒ **只在组件挂载时拉一次** ⇒
 * **指数卡 / 跑马灯的涨跌幅从头到尾不变** ⇒
 * 用户反馈「指数和股票涨跌幅不会实时刷新」。
 *
 * （个股价格还能动，是因为 `LiveQuotesGate` 的全局轮询会写 `QUOTES`；
 *   但指数走的是 `/market/indices`，**不在那个轮询范围内**。）
 *
 * ## 现在的做法
 *
 * - 挂载时拉一次（拿权威**清单** + 首帧价格）
 * - 之后每 **5 秒**刷新一次价格（与 `REMOTE_POLL_MS` 对齐）
 *
 * ⚠️ **实测成本极低**：`GET /market/indices` 实测 **78 ~ 96ms**（11 个指数），
 *    比拉全量行情（300 条 / 174~280ms）还快。
 *
 * ⚠️ **模块级单例** —— `MarketScreen` 和 `WatchScreen` 都用这个 Hook
 *    ⇒ 若各自建定时器 ⇒ **同一份数据被拉两遍**（2 倍请求）。
 *    ⇒ 改成**单例 store**：一个定时器 + 多个订阅者。
 */

/* ---- 模块级单例 store ---- */

interface IndicesStore {
  list: RemoteIndex[];
  loading: boolean;
  error: string | null;
}

/**
 * ⚠️ **snapshot 必须「不可变」** —— `useSyncExternalStore` 用 `Object.is`
 *   比较新旧 snapshot ⇒ **引用不变 ⇒ React 直接跳过重渲染**。
 * ⇒ 所以每次更新都要**换一个新对象**，绝不能原地改。
 */
let indicesSnapshot: IndicesStore = { list: [], loading: true, error: null };
const indicesListeners = new Set<() => void>();
let indicesTimer: ReturnType<typeof setInterval> | null = null;
let indicesRefCount = 0;
/** 正在拉取（防重叠） */
let indicesPolling = false;

/** 通知订阅者 */
function emitIndices(): void {
  indicesListeners.forEach((l) => {
    try {
      l();
    } catch {
      /* 忽略单个订阅者异常 */
    }
  });
}

/**
 * 拉一次指数并写入行情表。
 *
 * ⚠️ **失败时保留上一次数据**（不清空）⇒ 偶发网络抖动不会让指数卡变空白。
 */
async function loadIndices(): Promise<void> {
  if (indicesPolling) return;
  indicesPolling = true;
  try {
    const r = await api.market.fetchIndices();
    // ⚠️ 指数同样要写入行情表，否则 IndexCard(findQuote) 取不到而直接 return null
    if (r?.length) {
      applyRemoteQuotes(
        r.map(
          (i): Quote => ({
            code: i.code,
            /**
             * ⭐⭐⭐ **2026-11-28** —— 指数名**强制中文**。
             *
             * 上游（新浪）对港股指数返回的 `name` 就是英文简写
             * （`HSI` / `HSTECH` / `HSCEI`）⇒ 页面显示英文，用户看不懂。
             *
             * ⇒ 用 `toIndexCnName()` 校正（后端已返回中文时保持不变）。
             */
            name: toIndexCnName(i.code, i.name),
            mkt: i.mkt,
            p: i.p,
            prev: i.prev,
            // ⚠️ `d` = **小数位数**（契约字段）⇒ 夹紧，防后端口径错误导致 `toFixed` 抛错
            d: normalizeDigits(i.d, 2),
            idx: true,
            change: i.change,
          }),
        ),
      );
      /**
       * ⭐⭐⭐ **2026-11-30 P0（方案 B）** —— HTTP 指数快照写入 **`indexPrices`**。
       *
       * ## 为什么
       *
       * `indexPrices` 用**后端码**做键（`sh000001` / `YM` / `rt_hkHSI`）
       * ⇒ 而 WS 推送里的指数 `s` **也是后端码**
       * ⇒ 两边写进**同一张表** ⇒ 读取路径只有一条 ⇒ 不会「两处值打架」。
       *
       * ## 为什么 HTTP 也要写
       *
       * WS 推送是**主路径**（秒级）⇒ 但**首次进 App** 时推送还没来
       * ⇒ 没有 HTTP 兜底 ⇒ 指数卡会短暂空白 / 显示静态假价。
       *
       * ⚠️ `setIndexQuote` 内部已做「**推送优先**」⇒ 最近 90 秒收到过推送
       *    ⇒ HTTP 快照**不覆盖**推送价 ⇒ 不会出现「数字来回跳」。
       */
      for (const i of r) {
        setIndexQuote(i.code, i.backCode, i.p, i.prev);
      }
    }
    /**
     * ⚠️ **登记指数代码**（2026-11-12）。
     *
     * 后端 `/market/indices` 是**指数的权威清单**
     * （`SH / SZ / CYB / KC50 / 000300 / HSI / HSTECH / HSCEI / HSI2611 / YM / IXIC / SPX`）。
     *
     * ⇒ 登记为**指数** ⇒ 不会混进「个股清单」
     *   （选股器 / 搜索建议 / 榜单 / 两融 …）。
     */
    registerBackendCodes(
      (r ?? []).map((i) => i.code),
      true,
    );
    /** ⚠️ 换新引用 ⇒ 触发 `useSyncExternalStore` 重渲染 */
    indicesSnapshot = { list: r ?? [], loading: false, error: null };
    emitIndices();
  } catch (e) {
    /** ⚠️ 保留旧数据，只记录错误 */
    indicesSnapshot = { ...indicesSnapshot, loading: false, error: errMsg(e) };
    emitIndices();
  } finally {
    indicesPolling = false;
  }
}

/** 启动单例轮询（引用计数 +1） */
function startIndicesPolling(): void {
  indicesRefCount += 1;
  if (indicesTimer) return;
  void loadIndices();
  indicesTimer = setInterval(() => {
    void loadIndices();
  }, INDICES_POLL_MS);
}

/** 停止单例轮询（引用计数 -1） */
function stopIndicesPolling(): void {
  indicesRefCount = Math.max(0, indicesRefCount - 1);
  if (indicesRefCount > 0) return;
  if (indicesTimer) {
    clearInterval(indicesTimer);
    indicesTimer = null;
  }
}

/** 订阅指数 store */
function subscribeIndices(cb: () => void): () => void {
  indicesListeners.add(cb);
  return () => {
    indicesListeners.delete(cb);
  };
}

function getIndicesSnapshot(): IndicesStore {
  return indicesSnapshot;
}

export function useRemoteIndices(): {
  list: RemoteIndex[];
  loading: boolean;
  error: string | null;
} {
  const snap = useSyncExternalStore(subscribeIndices, getIndicesSnapshot, getIndicesSnapshot);

  useEffect(() => {
    if (AUDIT) return undefined;
    startIndicesPolling();
    return () => {
      stopIndicesPolling();
    };
  }, []);

  return { list: snap.list, loading: snap.loading, error: snap.error };
}

/* ------------------------------------------------------------------ *
 * 标的清单（后端真实有的股票）
 * ------------------------------------------------------------------ */

/**
 * 取后端返回过的**可交易股票**代码清单（不含指数）。
 *
 * ⚠️ **2026-11-12 新增** —— 用于替换「静态表 + mock 补充」的标的清单：
 *   交易大厅 / 榜单 / 选股器 / 搜索建议 都改用本清单，
 *   ⇒ 页面上出现的每一个标的都**确实来自后端**。
 *
 * @param mkt 市场；不传取全部
 */
export function useBackendCodes(mkt?: MarketKey): string[] {
  /**
   * ⚠️ **2026-11-19 P0** —— **按需懒加载**。
   *
   * 之前启动时会预热全市场（8~28 秒的必然超时请求），
   * 现在改为**调用这个 Hook 的页面**才拉该市场的清单。
   */
  const { list } = useRemoteMarket(mkt);
  return useMemo(
    () => (list ? getBackendCodes(mkt) : []),
    [list, mkt],
  );
}

/**
 * 取后端返回过的**个股**代码清单（**必定排除指数**）。
 *
 * ⚠️ **2026-11-12** —— 这是「个股列表」类页面（选股器 / 搜索建议 /
 *   榜单 / 两融 / 大宗交易 / ADR / 盘前盘后）的**唯一标的来源**。
 *
 *   之前这些页面用静态 `ALL_STOCK_CODES` ⇒ 会漏出后端没有的标的
 *   （如 `09992` 泡泡玛特 / `601899` 紫金矿业 / `600900` 长江电力 /
 *   `TSLA` 特斯拉 / `AMD` 超威 …）⇒ 页面上出现的是**假标的 + 静态假价**。
 *
 * ⚠️ 后端清单**未就绪**时返回 `[]`（调用方决定是否回退静态表）。
 *
 * @param mkt 市场；不传取全部
 */
export function useBackendStockCodes(mkt?: MarketKey): string[] {
  /** 订阅后端清单变化（后端拉到数据 ⇒ 触发重渲染） */
  const version = useSyncExternalStore(
    subscribeUniverse,
    getUniverseVersion,
    getUniverseVersion,
  );
  /**
   * ⚠️ **2026-11-19 P0** —— **按需懒加载**。
   *
   * 这个清单是「个股列表」类页面的**唯一标的来源**，
   * 而那些页面（选股器 / 搜索 / CCASS）**用户不点就不会看**。
   *
   * ⇒ 现在由**调用方所在页面**触发该市场的行情拉取，
   *    不再在 App 启动时预热全市场（8~28 秒的必然超时请求）。
   */
  useRemoteMarket(mkt);
  return useMemo(() => getBackendStockCodes(mkt), [mkt, version]);
}

/**
 * 后端标的清单是否已就绪。
 */
export function useHasBackendCodes(): boolean {
  useSyncExternalStore(
    subscribeUniverse,
    getUniverseVersion,
    getUniverseVersion,
  );
  return hasBackendCodes();
}

/* ------------------------------------------------------------------ *
 * 资金（钱包 / 持仓 / 汇率）
 * ------------------------------------------------------------------ */

export interface RemoteFundsState {
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

/**
 * 拉取钱包 + 持仓 + 汇率，并写入静态资金表。
 *
 * ⚠️ 未登录时后端返回 40100 ⇒ 静默失败（保留演示数据）。
 *
 * ⭐ **2026-11-16 P0 修复 —— APK 上持仓一直不显示**
 *
 * ## 根因（实测）
 *
 * `useSessionBootstrap` 是**异步**恢复 token 的：
 * ```
 * AsyncStorage.getItem('hst.token')  ← 异步（Android 首次读盘更慢）
 *   → api.setAccessToken(token)      ← 这时内存里才有 token
 * ```
 * 而本 Hook 原先**没有等 token** ⇒ App 冷启动后直接进「资产」Tab 时，
 * `accessToken` 还是 `null` ⇒ 请求**不带 Authorization** ⇒ 后端返 `40100`
 * ⇒ `Promise.all` 直接 reject ⇒ `applyRemotePositions` **never 执行**
 * ⇒ `HOLDINGS` 保持空数组 ⇒ **持仓不显示**。
 *
 * （后端返的是 HTTP 200 + body `code:40100`，不是 HTTP 401；
 *   且 `client.ts` 的 401 分支里 `if (accessToken)` 恰好为 false
 *   ⇒ 既不续期也不触发 `onUnauthorized` ⇒ **只是静默失败**。）
 *
 * ## 为什么 H5 正常、APK 不正常
 *
 * H5 是「先登录、再点进资产页」⇒ token 早就在内存里 ⇒ 正常。
 * APK 常走「冷启动直接落在资产 Tab」⇒ 命中时序窗口；
 * 且 Android 的 AsyncStorage 首次读盘比浏览器 localStorage 慢 ⇒ 更容易命中。
 *
 * ## 现在怎么做
 *
 * ① `await waitForToken()` —— 等 token 就绪（持久化里没有 token ⇒ 立刻放弃，
 *    不拖慢首屏）；
 * ② 仍遇 `40100` ⇒ **重试一次**（覆盖「token 刚恢复但内存还没同步」的竞态）；
 * ③ 失败**不再中断** `applyRemoteWallet` / `applyRemotePositions`
 *    ⇒ 钱包和持仓**各自独立**写入，一个失败不影响另一个；
 * ④ **登录态变化时重新拉取** —— 首次进入若因为未登录而失败，
 *    用户登录后必须能自动拿到持仓（原先只在挂载时拉一次 ⇒ 永远拿不到）。
 */
export function useRemoteFunds(): RemoteFundsState {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  /**
   * ⭐ **登录态**（2026-11-16 P0）。
   *
   * 登录 / 登出时**重新拉一次**资金数据：
   * - 登录后 ⇒ 补上持仓 / 钱包（之前因无 token 而失败）；
   * - 登出后 ⇒ 清空（后端会返 40100 ⇒ `applyRemotePositions([])` 清空本地）。
   */
  const logged = useAppStore((s) => s.user.logged);

  /** 只负责请求，不 setState */
  const load = useCallback(async () => {
    if (AUDIT) return;

    /**
     * ⭐ **等 token 就绪**（2026-11-16 P0 修复）。
     *
     * 没有 token ⇒ 用户本来就没登录 ⇒ 直接放弃（不拖慢首屏）。
     */
    const token = await waitForToken();
    if (!token) {
      /* 未登录 ⇒ 后端会返 40100，仍发一次让钱包/持仓保持「后端为准」的语义 */
    }

    /**
     * 汇率（`GET /fund/fx-rates`）
     *
     * ⚠️ **2026-11-18 实测** —— 该接口**需要登录**（未登录返 `40100`）
     *    ⇒ 拿不到时 `FX_STATUS.fromRemote` 保持 `false`
     *    ⇒ 页面显示 `--`（不显示用占位汇率算出的假数字）。
     *
     * ⚠️ 登录态变化时会重新 `load()`（见下）⇒ 登录后必然能拿到。
     */
    try {
      const rates = await api.fund.fetchFxRates();
      applyRemoteRates(rates?.rates ?? []);
    } catch {
      /* 未登录 / 网络失败 —— 保持「汇率未就绪」状态 */
    }

    /**
     * ⭐ **钱包与持仓各自独立**（2026-11-16 P0 修复）。
     *
     * 之前用 `Promise.all` ⇒ **任一失败两个都不写**
     * （钱包接口失败 ⇒ 持仓数据也一起丢）。
     *
     * 现在**各自 `catch`** ⇒ 钱包能拿到就写钱包，持仓能拿到就写持仓。
     */
    await Promise.all([
      /**
       * 40100 ⇒ 可能是 token 刚恢复但内存还没同步 ⇒ **重试一次**。
       */
      api.fund
        .fetchWallet()
        .then((w) =>
          /**
           * ⭐⭐ **2026-11-19** —— 把后端 `data.pnl`（账户总盈亏）一起写进去。
           *
           * ⚠️ `pnl` 才是「总盈亏」的权威口径（浮动 + 已实现），
           *    `positions.summary.profit` 只是**浮动**部分。
           */
          applyRemoteWallet(w?.wallets ?? [], w?.pnl ?? null),
        )
        .catch(async (e) => {
          if (e instanceof api.ApiError && e.isUnauthorized) {
            const t = await waitForToken(1500);
            if (t) {
              try {
                const w = await api.fund.fetchWallet();
                applyRemoteWallet(w?.wallets ?? [], w?.pnl ?? null);
                return;
              } catch {
                /* 仍然失败 ⇒ 保留上一次的钱包 */
              }
            }
          }
          throw e;
        }),
      api.fund
        .fetchPositions()
        .then((p) => {
          const list = p?.positions ?? [];
          /**
           * ⭐⭐ **2026-11-18** —— 把后端 `summary`（权威合计）一起写进去。
           *
           * `summary.marketValue` = 持有总市值
           * `summary.profit` = 总盈亏
           * `summary.profitPct` = 总盈亏率
           * `summary.lockedQty` = 总待解锁持仓
           * `summary.unpriced` = 没拿到现价的持仓数
           */
          applyRemotePositions(list, p?.summary ?? null);
          /**
           * ⭐ **2026-11-17** —— **按持仓代码补拉行情**。
           *
           * ## 为什么必须
           *
           * 后端 `GET /market/quotes` 全市场有 5500+ 只，但**分页只返回 200 条**
           * （按代码升序，全是 `600xxx`）⇒ 科创板等排在后面的标的
           * （如 `688802`）**永远不在行情表里**。
           *
           * ⇒ `findQuote(code)` 返回 `undefined`
           * ⇒ `MyFundsScreen` 的「现价」列退化成成本价、`OpenScreen` 的
           *    「当日盈亏」恒为 0 ⇒ **用户看到「持仓列表不显示任何信息」**。
           *
           * ⇒ 现在拿到持仓后，用 `codes=<持仓代码>` **精确补拉一次**行情
           *    写进行情表（`fetchQuotes` 内部会把纯码转成后端格式）。
           */
          const codes = list.map((x) => x.code).filter(Boolean);
          if (!codes.length) return;
          return api.market
            .fetchQuotes(undefined, codes)
            .then((q) => {
              applyRemoteQuotes(q ?? []);
            })
            .catch(() => {
              /* 补拉失败不影响持仓本身（后端已给 currentPrice 兜底） */
            });
        })
        .catch(async (e) => {
          if (e instanceof api.ApiError && e.isUnauthorized) {
            const t = await waitForToken(1500);
            if (t) {
              try {
                const p = await api.fund.fetchPositions();
                applyRemotePositions(p?.positions ?? [], p?.summary ?? null);
                return;
              } catch {
                /* 仍然失败 ⇒ 保留上一次的持仓 */
              }
            }
          }
          throw e;
        }),
    ]);

    /**
     * ⭐ **v2.8** —— 拉取 T+1 交收规则（`GET /fund/settle`）。
     *
     * ⚠️ 失败**不阻断**主流程（规则只是提示文案，缺失时退化为不显示）。
     */
    api.fund
      .fetchSettle()
      .then((s) => {
        applySettleRules(s?.rules ?? {});
      })
      .catch(() => {
        /* 未登录 / 网络失败 —— 忽略 */
      });
  }, []);

  useEffect(() => {
    alive.current = true;
    load().then(
      () => {
        if (!alive.current) return;
        setLoading(false);
      },
      (e) => {
        if (!alive.current) return;
        setError(errMsg(e));
        setLoading(false);
      },
    );
    return () => {
      alive.current = false;
    };
    /**
     * ⭐ **2026-11-16 P0** —— 依赖 `logged` ⇒ 登录 / 登出时**自动重拉**。
     *
     * 原先只依赖 `[load]`（`load` 是 `useCallback([])`，恒定）
     * ⇒ 只在挂载时拉一次 ⇒ 首次因无 token 而失败后**永远不会重试**。
     */
  }, [load, logged]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await load();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [load]);

  return { loading, error, refresh };
}

/* ------------------------------------------------------------------ *
 * 订单
 * ------------------------------------------------------------------ */

/**
 * 拉取订单列表并写入本地 store。
 *
 * ⚠️ 后端 `status` 取值与前端不同
 *    （后端：`pending` / `filled` / `cancelled` / `reviewing`；
 *      前端额外有 `reviewing` 审核中），此处做映射。
 */
export function useRemoteOrders(): {
  loading: boolean;
  refresh: () => Promise<void>;
} {
  const [loading, setLoading] = useState(true);
  const alive = useRef(true);
  /** ⭐ **2026-11-16 P0** —— 登录态（登录后自动重拉） */
  const logged = useAppStore((s) => s.user.logged);

  const load = useCallback(async () => {
    if (AUDIT) return;
    /**
     * ⭐ **2026-11-16 P0** —— **等 token 就绪**。
     *
     * 与 `useRemoteFunds` 同一个竞态：冷启动时 `accessToken` 可能还是 `null`
     * ⇒ 请求不带 Authorization ⇒ 后端返 `40100`
     * ⇒ `Promise.all` reject ⇒ **订单 / 提现单都写不进去**
     * ⇒ 「我的订单」页空白。
     */
    await waitForToken();
    const [orders, withdrawals] = await Promise.all([
      api.trade.fetchOrders({ pageSize: 100 }),
      api.fund.fetchWithdrawals({ pageSize: 100 }),
    ]);
    const store = useAppStore.getState();
    const list = orders?.list ?? [];
    /**
     * ⚠️ **2026-11-12：后端为空也清空本地** ——
     * 之前 `if (list.length)` ⇒ 用户实际没有委托时，
     * 页面上仍显示本地演示委托（`MOCK_ORDERS`）。
     * ⇒ 现在以**后端为准**：空就是空。
     */
    store.setOrders(list as never);
    const w = withdrawals?.items ?? [];
    store.setWithdrawOrders(w as never);
  }, []);

  useEffect(() => {
    alive.current = true;
    load().then(
      () => {
        if (!alive.current) return;
        setLoading(false);
      },
      () => {
        if (!alive.current) return;
        setLoading(false);
      },
    );
    return () => {
      alive.current = false;
    };
    /**
     * ⭐ **2026-11-16 P0** —— 依赖 `logged` ⇒ 登录后自动重拉订单。
     */
  }, [load, logged]);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      await load();
    } catch {
      /* 保留本地数据 */
    } finally {
      setLoading(false);
    }
  }, [load]);

  /**
   * ⭐⭐ **2026-11-18** —— **Socket 推送 ⇒ 订单状态变化 ⇒ 自动重拉**。
   *
   * ## 为什么需要
   *
   * 涨停板买单提交后，**是否真的买入由后台审核决定**。
   * ⇒ 后台审核有结果时，前端必须能感知 ⇒ 否则订单永远停在「待成交」。
   *
   * ## 机制
   *
   * - Socket 推**用户定向消息** ⇒ `App.tsx` 广播 `emitOrderChanged()`；
   * - 这里订阅 ⇒ **重新拉 `GET /trade/orders`**（权威）
   *   **+ 重新拉 `GET /fund/positions`**（审核成交后该票才进持仓列表）。
   *
   * ⚠️ 推送只当**信号**，数据仍以后端 HTTP 接口为准。
   */
  useEffect(() => {
    if (AUDIT) return;
    return onOrderChanged(() => {
      void load();
      /**
       * 审核成交 ⇒ 该票会进持仓 ⇒ **持仓也要重拉**。
       *
       * ⚠️ 只拉订单不够：订单变「已成交」了，持仓列表却还是旧的
       *    ⇒ 用户看不到自己买的票。
       */
      void api.fund
        .fetchPositions()
        .then((p) => {
          applyRemotePositions(p?.positions ?? [], p?.summary ?? null);
        })
        .catch(() => {
          /* 持仓拉取失败 —— 不影响订单状态更新 */
        });
    });
  }, [load]);

  /**
   * ⭐⭐ **2026-11-18** —— **轮询兜底**（Socket 推送之外的第二条通道）。
   *
   * ## 为什么需要轮询兜底
   *
   * Socket 推送是**主通道**，但：
   * - 后端审核时可能**不推**消息（或推的 `actions` 不是 `sendUserMessage`）；
   * - Socket 端口挂了 / 预检判定关闭 ⇒ **完全没有推送**。
   *
   * ⇒ 没有兜底的话，涨停单会**永远停在「待成交」**，用户看不到审核结果。
   *
   * ## ⭐ 零开销设计
   *
   * **只有存在 `reviewing`（等后台审核）订单时才轮询**：
   * - 没有待审订单 ⇒ **不启动定时器** ⇒ 零额外请求；
   * - 有待审订单 ⇒ 每 **8 秒**拉一次（与行情轮询同频），
   *   直到该订单不再是 `reviewing`。
   *
   * ⚠️ 轮询只调 `GET /trade/orders`（轻量）；
   *    持仓的刷新交给 Socket 推送 + 用户下拉刷新（持仓本身由后台审核后写入）。
   */
  const orders = useAppStore((s) => s.orders);
  const hasReviewing = useMemo(
    () => orders.some((o) => o.status === 'reviewing'),
    [orders],
  );

  useEffect(() => {
    if (AUDIT) return;
    /** 没有待审订单 ⇒ 不轮询（零开销） */
    if (!hasReviewing) return undefined;
    const timer = setInterval(() => {
      void load();
    }, 8000);
    return () => clearInterval(timer);
  }, [hasReviewing, load]);

  return { loading, refresh };
}

/* ------------------------------------------------------------------ *
 * 站内信未读数
 * ------------------------------------------------------------------ */

/**
 * ⚠️ **2026-11-14 内测反馈 #1** —— 全站拉取站内信未读数。
 *
 * ## 为什么需要
 *
 * 角标（`MailButton`）出现在**市场 / 自选 / 我的**三个 Tab 的右上角，
 * 但之前消息**只在打开「消息中心」页时才拉取**
 * ⇒ 其它页面的角标用的是**持久化的旧数据**
 * ⇒ 出现「没有信息却显示数字」「数字与内容对不上」。
 *
 * ## 实现
 *
 * 挂在 `RootNavigator`（应用级）⇒ 登录后**全局**拉一次，
 * 角标随时是后端权威值（`GET /user/messages` 响应里的 `unreadCount`）。
 *
 * ⚠️ 未登录时后端返 401 ⇒ 忽略（角标保持 `null` ⇒ 不显示）。
 * ⚠️ 审计模式跳过远端，避免污染静态基线。
 */
export function useRemoteUnreadCount(): void {
  const logged = useAppStore((s) => s.user.logged);
  const setUnreadCount = useAppStore((s) => s.setUnreadCount);

  useEffect(() => {
    if (AUDIT) return;
    /** ⚠️ 未登录 ⇒ 不请求（避免 401 噪音），并清空计数 */
    if (!logged) {
      setUnreadCount(null);
      return;
    }
    let alive = true;
    /**
     * ⭐ **2026-11-16 P1** —— 角标**推迟到首帧之后**再拉。
     *
     * 角标不在首屏（要进「我的」页或看到红点才重要）⇒ 不该和首屏请求抢带宽。
     */
    const cancel = afterFirstFrame(() => {
      api.user
        .fetchMessages({ page: 1, pageSize: 1 })
        .then(
          (r) => {
            if (!alive) return;
            const uc = r?.unreadCount;
            /**
             * ⚠️ 后端给了权威未读数就用它；
             * 没给（老后端）才退回前端自算。
             */
            if (typeof uc === 'number' && Number.isFinite(uc)) {
              setUnreadCount(uc);
            } else {
              const list = r?.list ?? [];
              setUnreadCount(list.filter((m) => !m.read).length);
            }
          },
          () => {
            /* 静默失败：保留上次计数 */
          },
        );
    });
    return () => {
      alive = false;
      cancel();
    };
  }, [logged, setUnreadCount]);
}

/* ------------------------------------------------------------------ *
 * 当日成交费用（P2-1）
 * ------------------------------------------------------------------ */

/**
 * ⚠️ **2026-11-14 P2-1 新增** —— 拉取各币种的**当日成交费用**。
 *
 * ## 为什么需要
 *
 * 资产卡右下角「费用明细 ›」显示的是**当日费用**（原型 `feeToday(cur)`）：
 * ```js
 * const feeToday=cur=>feeRecs(cur).filter(r=>同一天).reduce((a,r)=>a+r.f.total,0)
 * ```
 * 但 RN 侧 `balances[].fee` 之前**写死 0** ⇒ 入口永远显 `0.00`，
 * 点进详情页却可能有一堆记录 ⇒ **入口数字与详情页对不上**。
 *
 * ## 实现
 *
 * 对 3 个币种各调一次 `GET /fund/fees?currency=XX&side=all`，
 * 按「今天」过滤后求和（`total` 字段 = 该笔成交的总费用）。
 *
 * ⚠️ 时间戳必须过 `toMs()`（后端可能是秒级或 `2026000` 缺陷值）。
 *
 * ⚠️ 未登录 ⇒ 不请求，置 `null`（显示 `--`，而不是假的 `0.00`）。
 */
export function useRemoteTodayFees(): void {
  const logged = useAppStore((s) => s.user.logged);
  const setTodayFees = useAppStore((s) => s.setTodayFees);

  useEffect(() => {
    if (AUDIT) return;
    if (!logged) {
      setTodayFees({ CNY: null, HKD: null, USD: null });
      return;
    }
    let alive = true;
    const cur = ['CNY', 'HKD', 'USD'] as const;
    /**
     * ⭐ **2026-11-16 P0** —— **等 token 就绪**（与 `useRemoteFunds` 同一个竞态）。
     *
     * 冷启动时 `accessToken` 可能还是 `null` ⇒ 请求不带 Authorization
     * ⇒ 后端返 `40100` ⇒ `catch(() => null)` ⇒ 费用显示 `--`（而不是真实的 0）。
     */
    void (async () => {
      await waitForToken();
      if (!alive) return;
      const vals = await Promise.all(
        cur.map((c) =>
          api.fund
            .fetchFees(c, 'all')
            .then((r) => {
              if (!alive) return null;
              const td = new Date().toDateString();
              let sum = 0;
              let any = false;
              for (const g of r?.groups ?? []) {
                for (const f of g.fees ?? []) {
                  const ms = toMs(f.time || Date.parse(f.date) || 0);
                  if (ms <= 0) continue;
                  any = true;
                  if (new Date(ms).toDateString() === td) sum += Number(f.total) || 0;
                }
              }
              /**
               * ⚠️ 后端没返回任何记录 ⇒ 该币种**确实没有成交** ⇒ `0`（不是 `null`）。
               * 只有**请求失败**才是 `null`（未知）。
               */
              return any ? sum : 0;
            })
            .catch(() => null),
        ),
      );
      if (!alive) return;
      setTodayFees({
        CNY: vals[0],
        HKD: vals[1],
        USD: vals[2],
      });
    })();
    return () => {
      alive = false;
    };
  }, [logged, setTodayFees]);
}

/* ------------------------------------------------------------------ *
 * 自选
 * ------------------------------------------------------------------ */

/**
 * 自选 —— **纯本地存储**（2026-11-16 后端确认）
 *
 * ## 后端原话
 *
 * > 「自选不需要接口，直接在本地存储」
 *
 * ## 实测的接口问题
 *
 * | 接口 | 实测结果 |
 * |---|---|
 * | `GET /user/watchlist` | 正常返回（但会**覆盖**本地自选） |
 * | `POST /user/watchlist` | 404 |
 * | `DELETE /user/watchlist/{code}` | **空响应体**（前端解析失败） |
 * | `PUT /user/watchlist` | 排序同步不可靠 |
 *
 * ## 现在
 *
 * 这个 Hook **保留为占位**（避免改动 6 个调用点的 import），
 * 但**不再发任何请求**，也**不会覆盖本地自选**。
 *
 * ⇒ 自选列表完全由 **Zustand + AsyncStorage** 驱动（`hst.app` → `watchlist`）。
 */
export function useRemoteWatchlist(): {
  loading: boolean;
  refresh: () => Promise<void>;
} {
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    /**
     * ⭐ **纯本地** —— 无需拉取。
     * 保留 `loading` 语义（调用方有 `if (loading) return <Spinner />` 之类的分支）。
     */
    setLoading(false);
  }, []);

  return { loading, refresh };
}

/* ------------------------------------------------------------------ *
 * K 线 / 盘口
 * ------------------------------------------------------------------ */

/** 前端周期名 → 后端 period */
const PERIOD_MAP: Record<string, api.market.KlinePeriod> = {
  分时: 'min',
  五日: 'fiveDay',
  日K: 'day',
  周K: 'week',
  月K: 'month',
  /**
   * ⚠️ **2026-11-28 修复** —— 分钟级周期**缺失** ⇒ 全部回落成 `'day'`
   *   ⇒ 选「15分钟 / 30分钟 / 1小时 / 4小时」时显示的其实是**日 K**。
   *   （`src/components/KLineChart.tsx` 里的同名表是全的，这里补齐保持一致。）
   */
  '15分钟': 'min15',
  '30分钟': 'min30',
  '1小时': 'hour1',
  '4小时': 'hour4',
};

/** K 线序列（与原型 `seriesFor` 输出同构） */
export interface KlinePoint {
  o: number;
  h: number;
  l: number;
  c: number;
  v?: number;
  /**
   * ⚠️ **2026-11-14** —— K 线时间戳（秒）。
   *
   * 后端 `GET /market/kline` 每项都带 `t`（Unix 秒，UTC 零点）
   *   ⇒ 用于在图表底部渲染**日期刻度**（如 `11-07` / `11-10`）。
   *
   * ⚠️ 原型 `20261102.html` 的 `seriesFor()` 是**编造**的，没有时间戳，
   *   所以原型图表没有 X 轴日期 —— 现在按同花顺样式补上。
   */
  t?: number;
}

/**
 * 拉取真实 K 线。
 *
 * @param code 前端纯代码
 * @param period 前端周期名（`分时` / `日K` / …）
 *
 * ⚠️ 用「**请求键**」推导 loading，避免在 effect 里同步 `setState`
 *    （`react-hooks/set-state-in-effect` 规则）。
 */
export function useRemoteKline(
  code: string,
  period: string,
): { series: KlinePoint[] | null; loading: boolean; error: string | null } {
  /** 已完成请求的键 */
  const [done, setDone] = useState<string>('');
  const [series, setSeries] = useState<KlinePoint[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const key = `${code}|${period}`;

  useEffect(() => {
    let alive = true;
    if (!code || AUDIT) return;
    api.market
      /**
       * ⚠️ **2026-11-14** —— 拉取**更多历史**（后端实测支持 `limit=500`）。
       *
       * 之前固定 48 根 ⇒ 只能看最近 48 根，**没法左右拖动看历史**。
       * 现在按周期拉足：
       *   - 分时：120 根（1 分钟线）
       *   - 五日：240 根（后端 fiveDay 返回 5×48 分钟点）
       *   - 日K：500 根（≈2 年）
       *   - 周K / 月K：250 根
       */
      .fetchKline(
        code,
        PERIOD_MAP[period] ?? 'day',
        period === '分时' ? 120 : period === '五日' ? 240 : period === '月K' ? 250 : 500,
      )
      .then(
        (r) => {
          if (!alive) return;
          /**
           * ⚠️ **兜底：剔除「全零」K 线点**（2026-11-12）。
           *
           * 后端对 A 股指数返回 `o/h/l = 0`，若直接参与纵轴计算会得出
           * 退化坐标（`y ≈ -687,257`，68 万像素高的 SVG 矩形）。
           * `api.market.fetchKline` 已做修正，这里再兜一层，
           * 保证任何来源的数据都不会产生非法坐标。
           */
          const list = (r?.list ?? []).map((k) => {
            const c = Number.isFinite(k.c) ? k.c : 0;
            const o = Number.isFinite(k.o) && k.o > 0 ? k.o : c;
            const h = Number.isFinite(k.h) && k.h > 0 ? k.h : Math.max(o, c);
            const l = Number.isFinite(k.l) && k.l > 0 ? k.l : Math.min(o, c);
            return {
              o,
              h,
              l,
              c,
              v: Number.isFinite(k.v) ? k.v : 0,
              /** ⚠️ **2026-11-14** —— 带上时间戳，供 X 轴日期刻度使用 */
              t: Number.isFinite(k.t) ? k.t : undefined,
            };
          });
          setSeries(list.length ? list : null);
          setError(null);
          setDone(key);
        },
        (e) => {
          if (!alive) return;
          setError(errMsg(e));
          setSeries(null);
          setDone(key);
        },
      );
    return () => {
      alive = false;
    };
  }, [code, period, key]);

  return { series, loading: done !== key, error };
}

/* ------------------------------------------------------------------ *
 * 自选股迷你走势线（批量）
 * ------------------------------------------------------------------ */

/**
 * ⭐ **2026-11-15 用户需求** —— 「自选的走势线需要将拉取的数据改至 100 条」。
 *
 * ## 背景
 *
 * 原型 `spark()` 只画**两个点**（昨收 → 现价）⇒ 迷你图是一条直线，
 * 完全看不出盘中走势。
 *
 * ⇒ 现在改成拉**真实 K 线**（`period=min`，1 分钟线）**100 根**，
 *   画成真实的分时走势。
 *
 * ## 为什么是「批量」而不是每行一个请求
 *
 * 自选列表可能几十行 ⇒ 每行一个 `fetchKline` 会打出几十个并发请求。
 * ⇒ 改成：整页**一次性**批量拉取，结果放进模块级缓存，
 *   `Sparkline` 按 code 取用。
 */

/** 每个标的的走势点数（用户需求：100 条） */
export const TREND_POINTS = 100;

/** 模块级缓存：code → 收盘价序列 */
const trendCache = new Map<string, number[]>();
/** 缓存版本号（拉到新数据时递增，触发订阅者重渲染） */
let trendVersion = 0;
const trendListeners = new Set<() => void>();

function emitTrend() {
  trendVersion += 1;
  trendListeners.forEach((l) => {
    try {
      l();
    } catch {
      /* 忽略单个订阅者异常 */
    }
  });
}

function subscribeTrend(cb: () => void) {
  trendListeners.add(cb);
  return () => {
    trendListeners.delete(cb);
  };
}

function getTrendVersion() {
  return trendVersion;
}

/**
 * 读取某个标的的走势序列（实时订阅缓存变化）。
 *
 * @param code 前端纯代码
 * @returns 收盘价序列（长度 ≤ `TREND_POINTS`），未拉到时为空数组
 */
export function useTrendSeries(code: string): number[] {
  useSyncExternalStore(subscribeTrend, getTrendVersion, getTrendVersion);
  return trendCache.get(code) ?? EMPTY_TREND;
}

const EMPTY_TREND: number[] = [];

/**
 * 批量拉取自选股走势线。
 *
 * @param codes 前端纯代码数组
 * @param period 后端周期（默认 `min` = 1 分钟线）
 */
export function useRemoteTrends(
  codes: string[],
  period: api.market.KlinePeriod = 'min',
): void {
  const codesKey = codes.join(',');
  const key = `${period}|${codesKey}`;

  useEffect(() => {
    if (AUDIT) return;
    const list = codesKey.split(',').filter(Boolean);
    if (!list.length) return;

    let alive = true;
    /**
     * ⚠️ 串行拉取（不是 Promise.all）—— 避免几十个并发请求打爆后端。
     * 逐个拉、逐个写缓存 ⇒ 前面的行先出图，后面的行陆续补上。
     */
    (async () => {
      for (const code of list) {
        if (!alive) return;
        const r = await api.market.fetchKline(code, period, TREND_POINTS).catch(() => null);
        if (!alive) return;
        const arr = (r?.list ?? [])
          .map((k) => Number(k.c))
          .filter((c) => Number.isFinite(c) && c > 0);
        if (arr.length) {
          trendCache.set(code, arr.slice(-TREND_POINTS));
          emitTrend();
        }
      }
    })();

    return () => {
      alive = false;
    };
  }, [key, codesKey, period]);
}

/** 盘口档位 */
export interface BookLevel {
  price: number;
  volume: number;
}

/**
 * 拉取五档盘口。
 *
 * ⭐⭐ **2026-11-28 —— 页面打开才订阅盘口**。
 *
 * ## 为什么
 *
 * TickFlow WS 硬上限 200 标的、盘口上限 15 只
 * ⇒ 之前后端按「成交额最大」挑 15 只 ⇒ **和用户看的股票无关** ⇒ 盘口永远空。
 *
 * ⇒ 现在：**页面挂载 ⇒ 订阅该标的；页面卸载 ⇒ 退订**。
 *   后端 collector 3 秒内读到 ⇒ 重连 WS 并订阅 ⇒ 盘口开始推送。
 */
export function useRemoteOrderBook(
  code: string,
): { bids: BookLevel[]; asks: BookLevel[]; loading: boolean } {
  const [book, setBook] = useState<{ bids: BookLevel[]; asks: BookLevel[] }>({
    bids: [],
    asks: [],
  });
  const [done, setDone] = useState<string>('');

  useEffect(() => {
    let alive = true;
    if (!code || AUDIT) return;

    // ⚠️ 先订阅 ⇒ 让后端开始推该标的的盘口
    void api.market.subscribeDepth([code]);

    api.market.fetchOrderBook(code).then(
      (r) => {
        if (!alive) return;
        setBook({
          bids: (r?.bids ?? []).map((b) => ({ price: b.price, volume: b.volume })),
          asks: (r?.asks ?? []).map((a) => ({ price: a.price, volume: a.volume })),
        });
        setDone(code);
      },
      () => {
        if (!alive) return;
        setBook({ bids: [], asks: [] });
        setDone(code);
      },
    );
    return () => {
      alive = false;
      // ⚠️ 页面关闭 ⇒ 退订（否则一直占着 15 个名额）
      void api.market.unsubscribeDepth([code]);
    };
  }, [code]);

  return { ...book, loading: done !== code };
}

/* ------------------------------------------------------------------ *
 * 资讯
 * ------------------------------------------------------------------ */

/** 新闻条目（已转成前端展示结构） */
export interface RemoteNewsItem {
  title: string;
  tag: string;
  time: string;
  thumb: string;
  bg: [string, string];
  top?: string;
  down?: boolean;
  id: string;
  /** ⚠️ 2026-11-15 用户需求 —— 有图片才渲染缩略图；没有就不显示占位图 */
  thumbUrl?: string;
}

/**
 * 频道 → 后端 `channel` 参数。
 *
 * ⚠️ **2026-11-14 实测复核**：
 *  - 后端 `GET /news/list` **只认 `channel` 这一个筛选参数**
 *    （`cat` / `tag` / `type` / `category` / `filter` 等实测**全部无效**，
 *    传什么都返回全量 6 条）。
 *  - 频道名必须与后端**字面一致**（不是按 `tag` 字段匹配），
 *    实测各频道返回：
 *    ```
 *    channel=要闻    → total=2（港股收评 / 美联储议息）
 *    channel=财报站  → total=1（下周财报日历）★ 后端字面是「财报站」不是「财报」
 *    channel=美股    → total=0（当前无匹配）
 *    channel=港股    → total=1（腾讯回购）
 *    channel=新股    → total=1（星海智能上市）
 *    ```
 *  - ⚠️ **旧映射漏了「财报站」** ⇒ 该 tab 永远拿不到后端数据。
 */
const CHANNEL_MAP: Record<string, string> = {
  要闻: '要闻',
  财报站: '财报站',
  美股: '美股',
  港股: '港股',
  新股: '新股',
};

/**
 * 拉取某个频道的新闻。
 *
 * ⚠️ 后端当前 `/news/list` 返回空数组 ⇒ 有数据才用后端，否则保留静态内容。
 */
export function useRemoteNews(
  channel: string,
): { items: RemoteNewsItem[]; loading: boolean } {
  const [items, setItems] = useState<RemoteNewsItem[]>([]);
  const [done, setDone] = useState<string>('');

  useEffect(() => {
    let alive = true;
    const ch = CHANNEL_MAP[channel];
    if (!ch || AUDIT) return;
    api.content.fetchNewsList({ channel: ch, pageSize: 20 }).then(
      (r) => {
        if (!alive) return;
        const list = (r?.list ?? []).map((n) => ({
          id: n.id,
          title: n.title,
          tag: n.tag ?? '',
          /** ⚠️ 2026-11-17：后端 `time` 全是脏数据 `01-01 08:33`（publishAt 全是 2026000），正文里又无结构化发布时间 ⇒ 脏时间直接清空，列表不显示 */
          time: n.time && n.time !== '01-01 08:33' ? n.time : '',
          thumb: n.thumb ?? '',
          thumbUrl: n.thumbUrl ?? '',
          bg: (n.bg?.length ? n.bg : ['#6FB6F2', '#2D73C7']) as [string, string],
          top: n.top,
          down: n.down,
        }));
        setItems(list);
        setDone(ch);
      },
      () => {
        if (!alive) return;
        setItems([]);
        setDone(ch);
      },
    );
    return () => {
      alive = false;
    };
  }, [channel]);

  return { items, loading: done !== CHANNEL_MAP[channel] };
}

/* ------------------------------------------------------------------ *
 * 通用：任意接口
 * ------------------------------------------------------------------ */

export interface RemoteState<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  refresh: () => void;
}

/**
 * 拉取任意接口数据。
 *
 * @param fetcher 请求函数
 * @param deps 依赖数组（变化时重新拉取）
 * @param immediate 是否立即拉取（默认 true）
 *
 * ⚠️ `fetcher` 通过 `useEffect` 依赖传入，**不要在 render 里改 ref**。
 */
export function useRemote<T>(
  fetcher: () => Promise<T>,
  deps: unknown[] = [],
  immediate = true,
): RemoteState<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(immediate);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);

  /** 只负责请求，不 setState */
  const load = useCallback(
    () =>
      new Promise<T>((resolve, reject) => {
        try {
          fetcher().then(resolve, reject);
        } catch (e) {
          reject(e);
        }
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => {
    alive.current = true;
    if (immediate && !AUDIT) {
      load().then(
        (r) => {
          if (!alive.current) return;
          setData(r);
          setLoading(false);
        },
        (e) => {
          if (!alive.current) return;
          setError(errMsg(e));
          setLoading(false);
        },
      );
    }
    return () => {
      alive.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await load();
      if (alive.current) setData(r);
    } catch (e) {
      if (alive.current) setError(errMsg(e));
    } finally {
      if (alive.current) setLoading(false);
    }
  }, [load]);

  return { data, loading, error, refresh };
}
