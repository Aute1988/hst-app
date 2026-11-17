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
import { toMs } from '../utils/format';
import { isAuditMode } from '../utils/audit';
import { waitForToken } from '../api/tokenReady';
import { afterFirstFrame } from '../utils/afterFirstFrame';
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
 */
export function useRemoteMarket(market?: MarketKey): RemoteMarketState {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [count, setCount] = useState(0);
  const [list, setList] = useState<Quote[]>([]);
  const alive = useRef(true);

  /** 只负责请求，不 setState */
  const load = useCallback(
    () =>
      AUDIT
        ? Promise.resolve({ count: 0, list: [] as Quote[] })
        : api.market.fetchQuotes(market).then((l) => ({
            count: applyRemoteQuotes(l ?? []),
            list: l ?? [],
          })),
    [market],
  );

  useEffect(() => {
    alive.current = true;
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
  }, [load]);

  /** 手动刷新（下拉刷新） */
  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await load();
      setCount(r.count);
      setList(r.list);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [load]);

  return { loading, error, count, list, refresh };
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
}

/**
 * 拉取指数列表。
 *
 * ⚠️ **2026-11-12** —— 拉到后**同时登记进后端标的清单**，
 *    让列表页（交易大厅 / 榜单 / 选股器）能识别出「哪些是后端真实有的标的」。
 */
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
        // ⚠️ 指数同样要写入行情表，否则 IndexCard(findQuote) 取不到而直接 return null
        if (r?.length) {
          applyRemoteQuotes(
            r.map(
              (i): Quote => ({
                code: i.code,
                name: i.name,
                mkt: i.mkt,
                p: i.p,
                prev: i.prev,
                d: i.d ?? 2,
                idx: true,
                change: i.change,
              }),
            ),
          );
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

    // 汇率（公开接口，未登录也能拉）
    try {
      const rates = await api.fund.fetchFxRates();
      applyRemoteRates(rates?.rates ?? []);
    } catch {
      /* 未登录 / 网络失败 —— 忽略 */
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
        .then((w) => applyRemoteWallet(w?.wallets ?? []))
        .catch(async (e) => {
          if (e instanceof api.ApiError && e.isUnauthorized) {
            const t = await waitForToken(1500);
            if (t) {
              try {
                const w = await api.fund.fetchWallet();
                applyRemoteWallet(w?.wallets ?? []);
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
        .then((p) => applyRemotePositions(p?.positions ?? []))
        .catch(async (e) => {
          if (e instanceof api.ApiError && e.isUnauthorized) {
            const t = await waitForToken(1500);
            if (t) {
              try {
                const p = await api.fund.fetchPositions();
                applyRemotePositions(p?.positions ?? []);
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
