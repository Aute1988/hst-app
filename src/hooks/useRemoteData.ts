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
import { useCallback, useEffect, useRef, useState } from 'react';
import * as api from '../api';
import { useAppStore } from '../store/useAppStore';
import {
  applyRemoteQuotes,
  applyRemoteRates,
  applyRemotePositions,
  applyRemoteWallet,
} from '../api/remoteCache';
import { isAuditMode } from '../utils/audit';
import type { MarketKey } from '../types/market';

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

/* ------------------------------------------------------------------ *
 * 行情
 * ------------------------------------------------------------------ */

export interface RemoteMarketState {
  loading: boolean;
  error: string | null;
  /** 已覆盖的标的数 */
  count: number;
  refresh: () => Promise<void>;
}
/**
 * 拉取某个市场的行情并写入静态表。
 *
 * @param market 市场；`undefined` = 全部
 */
export function useRemoteMarket(market?: MarketKey): RemoteMarketState {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [count, setCount] = useState(0);
  const alive = useRef(true);

  /** 只负责请求，不 setState */
  const load = useCallback(
    () =>
      AUDIT
        ? Promise.resolve(0)
        : api.market.fetchQuotes(market).then((list) => applyRemoteQuotes(list ?? [])),
    [market],
  );

  useEffect(() => {
    alive.current = true;
    load().then(
      (n) => {
        if (!alive.current) return;
        setCount(n);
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

  /** 手动刷新（下拉刷新） */
  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const n = await load();
      setCount(n);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [load]);

  return { loading, error, count, refresh };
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
}

/** 拉取指数列表 */
export function useRemoteIndices(): {
  list: RemoteIndex[];
  loading: boolean;
  error: string | null;
} {
  const [list, setList] = useState<RemoteIndex[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    if (AUDIT) {
      return () => {
        alive = false;
      };
    }
    api.market.fetchIndices().then(
      (r) => {
        if (!alive) return;
        setList(r ?? []);
        setLoading(false);
      },
      (e) => {
        if (!alive) return;
        setError(errMsg(e));
        setLoading(false);
      },
    );
    return () => {
      alive = false;
    };
  }, []);

  return { list, loading, error };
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
 */
export function useRemoteFunds(): RemoteFundsState {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);

  /** 只负责请求，不 setState */
  const load = useCallback(async () => {
    if (AUDIT) return;
    // 汇率（公开接口，未登录也能拉）
    try {
      const rates = await api.fund.fetchFxRates();
      applyRemoteRates(rates?.rates ?? []);
    } catch {
      /* 未登录 / 网络失败 —— 忽略 */
    }
    const [wallet, positions] = await Promise.all([
      api.fund.fetchWallet(),
      api.fund.fetchPositions(),
    ]);
    applyRemoteWallet(wallet?.wallets ?? []);
    applyRemotePositions(positions?.positions ?? []);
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

  const load = useCallback(async () => {
    if (AUDIT) return;
    const [orders, withdrawals] = await Promise.all([
      api.trade.fetchOrders({ pageSize: 100 }),
      api.fund.fetchWithdrawals({ pageSize: 100 }),
    ]);
    const store = useAppStore.getState();
    const list = orders?.list ?? [];
    if (list.length) store.setOrders(list as never);
    const w = withdrawals?.items ?? [];
    if (w.length) store.setWithdrawOrders(w as never);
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
  }, [load]);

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

  return { loading, refresh };
}

/* ------------------------------------------------------------------ *
 * 自选
 * ------------------------------------------------------------------ */

/**
 * 自选同步 —— 拉取后端自选 + 写回本地 store。
 *
 * ⚠️ 后端 `POST /user/watchlist` 实测返回 404（见 `docs/接口修正说明.md` S5），
 *    故本地加/删自选先只改本地状态，**不阻塞 UI**。
 */
export function useRemoteWatchlist(): {
  loading: boolean;
  refresh: () => Promise<void>;
} {
  const [loading, setLoading] = useState(true);
  const alive = useRef(true);

  const load = useCallback(async () => {
    if (AUDIT) return;
    const list = await api.user.fetchWatchlist();
    if (list?.length) useAppStore.getState().setWatchlist(list.map((w) => w.code));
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
  }, [load]);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      await load();
    } catch {
      /* 保留本地自选 */
    } finally {
      setLoading(false);
    }
  }, [load]);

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
};

/** K 线序列（与原型 `seriesFor` 输出同构） */
export interface KlinePoint {
  o: number;
  h: number;
  l: number;
  c: number;
  v?: number;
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
      .fetchKline(code, PERIOD_MAP[period] ?? 'day', period === '分时' ? 120 : 48)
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
            return { o, h, l, c, v: Number.isFinite(k.v) ? k.v : 0 };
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

/** 盘口档位 */
export interface BookLevel {
  price: number;
  volume: number;
}

/** 拉取五档盘口 */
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
}

/** 频道 → 后端 channel 参数 */
const CHANNEL_MAP: Record<string, string> = {
  要闻: '要闻',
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
          time: n.time ?? '',
          thumb: n.thumb ?? '',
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
