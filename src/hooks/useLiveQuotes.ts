/**
 * 实时行情引擎 —— 对应原型 `index.html` 的 `tick()` / `tickClock()`
 *
 * 原型逻辑：
 *   setInterval(tick, 1500);
 *   function tick(){
 *     if(!REFRESH){tickClock();return}
 *     const changed=[];
 *     Object.values(Q).forEach(x=>{if(!x.live||Math.random()<.45)return;
 *       const old=x.p; x.p=+(x.p*(1+(Math.random()-.495)*x.vol)).toFixed(x.d);
 *       if(x.p!==old)changed.push(x.k)});
 *     changed.forEach(k=>{ ... e.classList.remove('flash'); void e.offsetWidth; e.classList.add('flash') ... });
 *     tickClock();
 *   }
 *
 * RN 实现：
 *   - 模块级单例 store，任何页面订阅同一份行情
 *   - `useLiveQuote(code)` 订阅单个标的，返回最新价 / 涨跌 / 方向
 *   - 价格变化时 `useFlash` 播放 `.flash { animation: fl .6s }` 等价动画
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { QUOTES, findQuote } from '../data/quotes';
import { direction, calcChange } from '../utils/format';
import { useTabVisible } from '../navigation/tabVisibility';
import { demandLive } from '../api/liveDemand';
import type { Quote } from '../types/market';

/** 实时价格表（覆盖静态 QUOTES.p） */
const prices: Record<string, number> = {};
/**
 * ⭐⭐⭐ **2026-11-28 修复（P0）—— **指数价格保护**（防「串台」）。
 *
 * ## 症状
 * 上证指数卡片显示 **「做空标普 500 ETF - ProShares」**，价格
 * 在 `3606.49`（上证指数）与 `34.01`（做空标普 ETF）之间**来回跳**。
 *
 * ## 根因
 * 美股 ETF 的 ticker 就是 **`SH`**（ProShares Short S&P 500 ETF）
 * ⇒ 后端代码 `gb_sh`（自建源）/ `usSH`（老后端）
 * ⇒ **与 A 股指数代码 `SH`（上证指数）正面冲突**。
 *
 * `src/api/remoteCache.ts` 的 `applyRemoteQuotes()` 已有
 * 「指数位 ⇒ 整条跳过」的兜底，**但那只管 `QUOTES`（静态表）**。
 * ⇒ 本文件维护的 **`prices`（实时价格表）没有任何保护**！
 * ⇒ 轮询 / 推送把 ETF 价格写进 `prices['SH']`
 * ⇒ 而 `IndexCard` 用的 `useLiveQuote(code)` **读的就是 `prices`**
 * ⇒ ⇒ **指数卡被 ETF 价顶掉**（且 `QUOTES` 与 `prices` 两个值不一致
 *      ⇒ 数字在两个值之间来回跳）。
 *
 * ## 修法
 * 在**写入实时价格表**的每个入口统一拦截：
 * **目标代码当前是指数、而进来的行情不是指数 ⇒ 拒绝写入。**
 *
 * ⭐ 这样即使适配层（`codeAdapter.ts`）漏判，
 *   指数行情也不会被个股 / ETF 顶掉。
 */
const indexProtectedCodes = new Set<string>();
/**
 * 标记某代码是**指数**（⇒ 其实时价格不接受「非指数行情」的覆盖）。
 *
 * 由 `src/api/remoteCache.ts` 在写入指数行情时调用。
 */
export function protectIndexCode(code: string): void {
  if (code) indexProtectedCodes.add(code);
}
/**
 * 某代码是否被标记为指数（且**当前行情不是指数**）。
 *
 * ⚠️ 这里查 `QUOTES[code]?.idx` ⇒ 只有**已经写入过指数行情**的代码
 *    才会被保护 ⇒ 顺序无关（先到先得，后到的指数行情不会被拒）。
 */
function isIndexSlot(code: string): boolean {
  if (indexProtectedCodes.has(code)) return true;
  const q = QUOTES[code];
  return !!q?.idx;
}
/**
 * ⭐⭐ **2026-11-26** —— **推送到达时刻**（每个代码）。
 *
 * ## 为什么需要
 *
 * 后端 **HTTP 快照有 ~30 秒缓存**（实测：2.5 分钟内 `600519` 的
 * `p` 只从 1466.33 变到 1465.39 一次），而 **Socket 推送是秒级的**
 * （实测个股每 3~5 秒一条）。
 *
 * ⚠️ **关键**：HTTP 的「请求时刻」**不等于**「数据时刻」——
 *    请求发生在 T，返回的可能是 T-30s 的缓存快照 ⇒
 *    **没法用时间戳比较来判断快照是否过期** ⇒
 *    ⇒ 只能按「**推送优先窗口**」处理（见 `PUSH_PRIORITY_MS`）。
 *
 * ⇒ 现在：记录每个代码**最近一次推送到达的时间**，
 *    只要该代码在窗口内收到过推送，HTTP 快照就**不覆盖**它的价格。
 */
const pushAt: Record<string, number> = {};
/**
 * ⭐⭐ **2026-11-26** —— **推送带来的昨收**（`pre_close`）。
 *
 * ⚠️ HTTP 快照的 `prev` 对 CN/HK **不可信**（`p == prev`）⇒
 *    推送的 `pre_close` 才是准确的 ⇒ 单独存一份，供行情表覆盖时取用。
 */
const pushPrev: Record<string, number> = {};
/** 订阅者集合 */
const listeners = new Set<() => void>();
/** 全局版本号（递增触发重渲染） */
let version = 0;

let timer: ReturnType<typeof setInterval> | null = null;

/** 是否开启实时刷新（对应原型 `REFRESH` 偏好开关） */
let refreshEnabled = true;

/**
 * ⚠️ **真实行情轮询器**（2026-11-12 新增）。
 *
 * ## 为什么需要
 *
 * 之前页面上的价格跳动是 `tick()` 里的 **`Math.random()` 假跳动** ——
 * 用户看到的「实时价格」其实是**随机数**，不是后端数据。
 *
 * ⇒ 现在：由 `setRemoteQuoteFetcher()` 注入真实的后端行情拉取函数，
 *    每 `REMOTE_POLL_MS`（8 秒）拉一次，写入 `prices` 并 `emit()`。
 *
 * ⚠️ **审计模式**下不轮询（见 `isAuditFrozen()`），
 *    保持原型 1:1 比对基线。
 */

/**
 * 注入的真实行情拉取函数（由 App 启动时设置）。
 *
 * ⚠️ **2026-11-26** —— 不再需要返回 `at`（快照时刻）：
 *    后端 HTTP 快照有 ~30 秒缓存 ⇒「请求时刻 ≠ 数据时刻」
 *    ⇒ 无法用时间戳比较判断新旧 ⇒ 改用「**推送优先窗口**」
 *    （见 `useLiveQuotes.ts` 的 `isPushAuthoritative`）。
 */
type RemoteFetcher = (mkt: 'CN' | 'HK' | 'US') => Promise<
  { code: string; p: number }[]
>;

let remoteFetcher: RemoteFetcher | null = null;
/**
 * ⭐⭐⭐ **2026-11-29 P0 性能** —— **轮询只拉「当前可见市场」**。
 *
 * ## 症状
 * 首页每 **5 秒**下载 **7.3 MB**（CN 2.0MB + HK 1.0MB + US 4.4MB）
 * ⇒ 首屏要等好几秒（「加载好久都没出来」）。
 *
 * ## 根因
 * `pollMarkets` 默认是 **三个市场全要** ⇒ 每一轮都拉全量三个市场，
 * 而用户**当前只看得见一个市场** ⇒ **2/3 的流量是纯浪费**。
 *
 * ## 修法
 * 维护一个「**当前聚焦市场**」（默认 `'CN'`）⇒ 轮询只拉它。
 *
 * ⚠️ **为什么不是「三个都停」**：
 *    切到港股页时，港股行情必须立刻是新的 ⇒ 聚焦市场由页面切换时设置。
 *    `MarketScreen` / `WatchScreen` 的 tab 切换会调 `setFocusMarket()`。
 *
 * ⚠️ **指数不受影响** —— 指数走 `/market/indices`（另一套轮询，1.3 KB）。
 */
let focusMarket: 'CN' | 'HK' | 'US' = 'CN';

/**
 * 设置「当前聚焦市场」—— **轮询只拉这个市场**。
 *
 * ⚠️ 页面切换市场时调用（见 `MarketScreen` / `WatchScreen`）。
 */
export function setFocusMarket(mkt: 'CN' | 'HK' | 'US'): void {
  focusMarket = mkt;
}

/** 取当前聚焦市场 */
export function getFocusMarket(): 'CN' | 'HK' | 'US' {
  return focusMarket;
}

/**
 * 远程轮询定时器 */
let remoteTimer: ReturnType<typeof setInterval> | null = null;
/** 是否已标记「价格在等后端」 */
let awaitingRemote = false;

/**
 * 注入真实行情拉取函数。
 *
 * @param fetcher 拉取函数；传 `null` 则退回本地随机跳动
 * @param getMarket 取当前市场（用于只轮询可见市场）
 */
export function setRemoteQuoteFetcher(
  fetcher: RemoteFetcher | null,
  getMarket?: () => 'CN' | 'HK' | 'US',
): void {
  remoteFetcher = fetcher;
  if (getMarket) {
    focusMarket = getMarket();
  }
}

/**
 * 设置当前聚焦的市场。
 *
 * ⚠️ **2026-11-16** —— 改为「**加入**轮询集合」而不是「替换」，
 *   否则切到港股就会**丢掉 A 股**的轮询（这正是原来的 bug）。
 */
export function setPollMarket(mkt: 'CN' | 'HK' | 'US'): void {
  focusMarket = mkt;
}

/**
 * 远程轮询间隔（毫秒）
 *
 * ⭐⭐⭐ **2026-11-26** —— 从 **15000** 改为 **5000**（5 秒）。
 *
 * ## 为什么可以改回来
 *
 * 2026-11-19 当初改成 15 秒的理由是：
 * > 后端 `GET /market/quotes`（200 条）实测要 **3.7 ~ 28.8 秒**才返回
 * > ⇒ 4 秒轮询 = 每 4 秒往服务器压 3 个必然超时的请求
 *
 * ⚠️ **这个前提已经不成立了** —— 2026-11-26 重新实测（两套后端）：
 *
 * | 请求 | 实测耗时 |
 * |---|---|
 * | `GET /market/quotes`（全量 300 条） | **174 ~ 280ms** |
 * | `GET /market/quotes?market=CN` | **172 ~ 415ms** |
 * | `GET /market/quotes?codes=<12 个指数>` | **94 ~ 133ms** |
 * | `GET /market/indices`（11 个指数） | **78 ~ 96ms** |
 * | **3 个市场并发** | **396 ~ 642ms** |
 *
 * ⇒ 后端**已经优化过**，不再是 4~29 秒。
 * ⇒ 5 秒轮询完全扛得住（每轮负载 ~600ms，占空比 12%）。
 *
 * ## 为什么是 5 秒
 *
 * - 用户要求「起码几秒一次」⇒ 5 秒是**肉眼可辨**的下限
 *   （再快没有意义 —— 后端快照本身就是 5 秒级更新）
 * - 与 `quoteCache.ts` 的 TTL（12s → 5s）**保持一致**，
 *   保证每轮轮询都能真正拿到新数据，而不是命中缓存
 * - 15 秒确实太久：用户看着 15 秒不动的价格会以为**App 卡死**
 *
 * ⚠️ **防重叠保护仍然保留**（`polling` 标志）——
 *   万一某轮后端变慢（网络抖动），不会请求堆叠。
 */
export const REMOTE_POLL_MS = 5000;

/**
 * 是否正在拉取中（防重叠）。
 *
 * ⚠️ **2026-11-19 P0 / 2026-11-26 保留** —— 防请求堆叠。
 * 后端若因网络抖动变慢（偶发 3~10 秒），上一轮还没回来就发下一轮
 * ⇒ 请求堆叠、互相排队，越滚越慢。
 * ⇒ 正在拉取时**直接跳过这一轮**。
 */
let polling = false;

/**
 * 立即拉一次真实行情（**三个市场并发**）。
 *
 * ⚠️ 拉到后会把 `awaitingRemote` 置 `true` ⇒
 *    本地 `tick()` **不再随机改动价格**（避免覆盖真实值）。
 */
export async function refreshRemoteQuotes(): Promise<void> {
  if (!remoteFetcher) return;
  /** ⚠️ 上一轮还没回来 ⇒ 跳过这一轮（防请求堆叠） */
  if (polling) return;
  polling = true;
  try {
    /**
     * ⭐⭐⭐ **2026-11-29 P0** —— **只拉「当前聚焦市场」**。
     *
     * 原来拉三个市场（CN + HK + US）⇒ 每轮 **7.3 MB**。
     * 现在只拉 `focusMarket` ⇒ 每轮 **1/3 的流量**（约 2.4MB，`light=1` 后更少）。
     *
     * ⚠️ 切市场时页面会调 `setFocusMarket()` ⇒ 下一轮就切过去了。
     */
    const mkts: ('CN' | 'HK' | 'US')[] = [focusMarket];
    const lists = await Promise.all(mkts.map((m) => remoteFetcher!(m)));
    let changed = false;
    for (const list of lists) {
      if (!list?.length) continue;
      for (const q of list) {
        if (!q?.code || !Number.isFinite(q.p)) continue;
        /**
         * ⭐⭐ **2026-11-26** —— **推送优先**：最近收到过推送的标的，
         *    不允许被 HTTP 快照覆盖。
         *
         * ## 为什么
         *
         * 后端 HTTP 快照有 **~30 秒缓存**（实测 2.5 分钟只变一次），
         * 而 Socket 推送是**秒级**的 ⇒
         * 若 HTTP 无条件覆盖 ⇒ 推送写进的新价**立刻被旧快照冲掉**
         * ⇒ 用户看到的还是「半天不动」，
         *    甚至**在两个值之间来回跳**（实测沪深300 在 3896.05 / 3883.24 之间反复切）。
         *
         * ⇒ 推送优先窗口内（90 秒 > 后端缓存周期）⇒ 价格以推送为准。
         *
         * ⚠️ 窗口过期后自动由 HTTP 接管 ⇒ 推送断了也能刷新（兜底不失效）。
         */
        if (isPushAuthoritative(q.code)) continue;
        /**
         * ⭐⭐⭐ **2026-11-28（P0）—— 指数价格保护**。
         *
         * ⚠️ 这条路径**没有** `idx` 标记（`RemoteFetcher` 只回 `{ code, p }`）
         * ⇒ 没法判断「进来的行情是不是指数」。
         *
         * ⇒ 保守做法：**目标代码已是指数位 ⇒ 本轮不写入**。
         *   （指数行情由 `/market/indices` 单独灌入，不会走这条轮询路径。）
         */
        if (isIndexSlot(q.code)) continue;
        if (prices[q.code] === q.p) continue;
        prices[q.code] = q.p;
        changed = true;
      }
    }
    if (!changed && awaitingRemote) return;
    awaitingRemote = true;
    emit();
  } catch {
    /* 网络失败：保留上一次的价格 */
  } finally {
    polling = false;
  }
}

/** 启动远程轮询 */
export function startRemotePolling(): void {
  if (remoteTimer) return;
  void refreshRemoteQuotes();
  remoteTimer = setInterval(() => {
    void refreshRemoteQuotes();
  }, REMOTE_POLL_MS);
}

/** 停止远程轮询 */
export function stopRemotePolling(): void {
  if (remoteTimer) clearInterval(remoteTimer);
  remoteTimer = null;
}

/**
 * 是否已经拿到过后端真实价格。
 *
 * ⚠️ 未拿到之前，本地 `tick()` 照常随机跳动（避免页面数字全 0）；
 *    拿到之后**完全交给后端**。
 */
export function hasRemotePrices(): boolean {
  return awaitingRemote;
}

/**
 * 标记「已拿到后端真实价格」⇒ 本地随机跳动**停用**。
 *
 * ⚠️ 供 `src/api/remoteCache.ts` 的 `applyRemoteQuotes()` 调用。
 */
export function markRemotePricesReady(): void {
  awaitingRemote = true;
}

function emit() {
  version += 1;
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  ensureTimer();
  return () => {
    listeners.delete(cb);
  };
}

function getVersion() {
  return version;
}

/**
 * 写入单个标的的实时价格（并通知订阅者重渲染）。
 *
 * ⚠️ 供 `src/api/remoteCache.ts` 在写入静态行情表时同步调用 ——
 *    否则页面显示的还是旧价格（价格表 `prices` 优先级高于静态表）。
 */
export function setLivePrice(code: string, p: number): void {
  if (!code || !Number.isFinite(p)) return;
  /** ⚠️ **2026-11-28（P0）—— 指数位不接受个股/ETF 的价格**（防「串台」） */
  if (isIndexSlot(code)) return;
  if (prices[code] === p) return;
  prices[code] = p;
  /**
   * ⭐ **2026-11-16 P0 修复 —— 「不同页面价格对不上」**
   *
   * ## 问题
   *
   * 全站有**两套**取价路径：
   * - `useLiveQuote(code)` → 读 `prices[code]`（**实时表**，含 Socket 推送）
   * - `OpenScreen` / `MyFundsScreen` → 读 `ALL_QUOTES[code].p`（**静态表**）
   *
   * `applyRemoteQuotes()` 会**同时**写两张表 ⇒ HTTP 轮询时两边一致。
   * 但 **Socket 推送**只走 `setLivePrices()` ⇒ **只更新 `prices`** ⇒
   * `ALL_QUOTES[code].p` 停在旧值 ⇒
   * **行情页显示新价、资产页显示旧价** ⇒ 用户看到「对不上价格」。
   *
   * ## 修复
   *
   * 写入 `prices` 的**同时**同步 `QUOTES[code].p`
   * （`ALL_QUOTES` 与 `QUOTES` 是**同一个对象** ⇒ 一次写入两处生效）。
   */
  const q = QUOTES[code];
  if (q) q.p = p;
  emit();
}

/**
 * 批量写入实时价格。
 */
export function setLivePrices(map: Record<string, number>): void {
  let changed = false;
  for (const [code, p] of Object.entries(map)) {
    if (!code || !Number.isFinite(p)) continue;
    /** ⚠️ **2026-11-28（P0）—— 指数位不接受个股/ETF 的价格**（防「串台」） */
    if (isIndexSlot(code)) continue;
    if (prices[code] === p) continue;
    prices[code] = p;
    /**
     * ⭐ **2026-11-16 P0** —— 同步静态表（见 `setLivePrice` 的说明）。
     */
    const q = QUOTES[code];
    if (q) q.p = p;
    changed = true;
  }
  if (changed) emit();
}

/**
 * ⭐⭐ **2026-11-26** —— **推送优先窗口**（毫秒）。
 *
 * ## 为什么是「窗口」而不是「时间戳比较」
 *
 * 后端 HTTP 快照有 **~30 秒缓存** ⇒
 * 「HTTP 请求发生的时刻」**不等于**「快照里数据的时刻」
 * ⇒ **无法**用时间戳大小判断「这份快照是否比推送旧」
 * ⇒ 实测正是因此出现了**数值来回跳**（沪深300 在 3896.05 / 3883.24 之间反复切换）。
 *
 * ## 规则
 *
 * 只要某个标的**在最近 `PUSH_PRIORITY_MS` 内收到过推送** ⇒
 * 该标的的**价格与昨收以推送为准**，HTTP 快照**不覆盖**。
 *
 * - 窗口取 **90 秒** ⇒ 大于后端 ~30 秒缓存周期 ⇒ 覆盖整个缓存窗口，
 *   推送不会刚到就被旧快照冲掉；
 * - 推送中断时，窗口自然过期 ⇒ HTTP 轮询**自动接管**（兜底不失效）。
 */
const PUSH_PRIORITY_MS = 90_000;

/**
 * ⭐⭐ **2026-11-26** —— 判断「某标的当前是否以推送为准」。
 *
 * @param code 标的代码
 * @returns `true` ⇒ 最近收到过推送 ⇒ **不要用 HTTP 快照覆盖**
 */
export function isPushAuthoritative(code: string): boolean {
  const pAt = pushAt[code];
  if (pAt === undefined) return false;
  return Date.now() - pAt < PUSH_PRIORITY_MS;
}

/**
 * ⭐⭐ **2026-11-26** —— 读某个标的的**推送实时价**（没有推送过则 `undefined`）。
 *
 * 供 `applyRemoteQuotes()` 在「推送优先」时取推送价，
 * 避免用 HTTP 快照的旧价覆盖新标的的行情表。
 */
export function getLivePrice(code: string): number | undefined {
  return prices[code];
}

/**
 * ⭐⭐ **2026-11-26** —— 读某个标的的**推送昨收**（没有推送过则 `undefined`）。
 *
 * ⚠️ HTTP 快照的 `prev` 对 CN/HK **不可信**（`p == prev`）⇒
 *    推送的 `pre_close` 才是准确的 ⇒ 优先用它。
 */
export function getLivePrev(code: string): number | undefined {
  return pushPrev[code];
}

/**
 * ⭐⭐ **2026-11-26** —— **推送过期阈值**（毫秒）。
 *
 * ## 为什么需要
 *
 * 实测（2026-11-26 15:22）：后端推的 `sh000300` 是
 * `p = 3883.24, t = 14:12`（unix `1795673520`），
 * 而同一时刻 `/market/indices` 返回 `p = 3896.05`（`t = 14:53`）⇒
 * **后端的指数推送带的是它自己的旧缓存**。
 *
 * ⇒ 若不加判断，页面会在「推送的旧价」与「HTTP 的新价」之间**来回跳**
 *    （实测沪深300 在 3896.05 / 3883.24 之间反复切）⇒ 用户看到「数字乱跳」。
 *
 * ## 阈值怎么定
 *
 * - 推送 `t` 是**数据时刻**（不是到达时刻）；
 * - HTTP 快照也有 ~30 秒缓存；
 * - ⇒ 取 **30 秒**：比后端缓存周期略短 ⇒ 略旧的推送会被丢弃，
 *   但仍比「HTTP 快照里的旧值」更可信。
 *
 * ⚠️ **没有 `t` 的推送**（如 `klineZfb` 批量榜）⇒ **不过期判定**，照常采纳
 *    （那类推送本来就带最新价）。
 */
const PUSH_MAX_AGE_MS = 30_000;

/**
 * ⭐⭐ **2026-11-26** —— 写入「推送行情」（价格 + 昨收）。
 *
 * ## 为什么需要 `prev`
 *
 * 涨跌幅靠 `calcChange(p, prev, change)` 算：
 * - 后端 `/market/quotes` 的 `prev` 对 CN/HK **不可信**（`p == prev`）⇒ 走 `change` 分支；
 * - 但 **Socket 推送的 `pre_close` 是准的**（实测与真实昨收完全一致）
 *   ⇒ 有了它就能走「昨收可信」分支，**自算出最准的涨跌幅**。
 *
 * ## 过期推送怎么办
 *
 * ⚠️ 后端**指数推送带旧缓存**（实测 `t` 落后 HTTP 快照 40 分钟）⇒
 *    ⇒ 用 `t`（数据时刻）判定，**过期直接丢弃**（不写价格表）。
 *
 * ⚠️ 只更新 `prices`（价格表）与 `QUOTES[code].p` / `.prev`。
 *    ⚠️ **不**改 `QUOTES[code].change` —— 那是后端 `%` 口径，
 *       `calcChange` 会优先用可信的 `prev`，不会走到 `change` 分支。
 */
export function setLiveQuotes(map: Record<string, { p: number; prev?: number; t?: number }>): void {
  let changed = false;
  const now = Date.now();
  for (const [code, v] of Object.entries(map)) {
    if (!code || !Number.isFinite(v.p)) continue;
    /**
     * ⭐⭐ **2026-11-26** —— **丢弃过期推送**。
     *
     * 后端指数推送带的是**自己的旧缓存** ⇒ 不判新鲜度就会用旧价盖掉新价。
     */
    if (v.t !== undefined) {
      const ageMs = now - v.t * 1000;
      if (ageMs > PUSH_MAX_AGE_MS) continue;
    }
    /**
     * ⭐⭐⭐ **2026-11-28（P0）—— 指数位不接受个股/ETF 的推送**（防「串台」）。
     *
     * ⚠️ **这是「跳来跳去」最主要的来源**：
     *   Socket 推送把 ETF（`usSH` / `gb_sh`）的价格写进 `prices['SH']`
     *   ⇒ 而指数卡 `IndexCard` 用的 `useLiveQuote('SH')` **读的就是 `prices`**
     *   ⇒ 上证指数卡显示 ETF 的名字 + ETF 的价格
     *   ⇒ 推送（ETF 价）与 HTTP 快照（指数价）**交替到达** ⇒ 数字来回跳。
     *
     * ⇒ 指数位 ⇒ **拒绝**写入（指数行情由 `/market/indices` 提供）。
     */
    if (isIndexSlot(code)) continue;
    const q = QUOTES[code];
    /** 昨收变了也算「有变化」⇒ 触发重渲染（涨跌幅会变） */
    const prevChanged = v.prev !== undefined && !!q && q.prev !== v.prev;
    /**
     * ⭐⭐ **2026-11-26** —— 记录推送到达时刻。
     *
     * ⇒ 之后 HTTP 轮询拿到**比这更旧**的快照时会跳过（推送优先），
     *    避免后端 ~30 秒缓存的旧快照把推送的新价冲掉。
     */
    pushAt[code] = now;
    if (v.prev !== undefined) pushPrev[code] = v.prev;
    if (prices[code] === v.p && !prevChanged) continue;
    prices[code] = v.p;
    if (q) {
      q.p = v.p;
      if (v.prev !== undefined) q.prev = v.prev;
    }
    changed = true;
  }
  if (changed) emit();
}

/**
 * 执行一次行情跳动。
 *
 * ⚠️ **2026-11-12：本地随机跳动已彻底移除**。
 *
 * 之前的实现用 `Math.random()` 改写价格 ⇒
 * 页面上显示的「实时价格」是**随机数**（还会覆盖后端真实价）。
 *
 * ⇒ 现在：**价格只能来自后端**（8 秒轮询 `/market/quotes`）。
 *    后端还没回来时显示静态基线价（原型基线），不再随机抖动。
 *
 * ⚠️ 保留本函数是为了兼容 `setInterval(tick, 1500)` 的调用点 ——
 *    定时器还在跑（`ensureTimer`），但**不做任何事**。
 */
function tick() {
  /* 行情刷新完全交给后端轮询 —— 此处不做任何本地改价 */
}

function ensureTimer() {
  if (timer) return;
  timer = setInterval(tick, 1500);
}

/** 关闭/开启实时刷新（设置页「行情刷新」开关） */
export function setLiveRefresh(on: boolean) {
  refreshEnabled = on;
  if (on) ensureTimer();
}

/** 当前是否开启实时刷新 */
export function isLiveRefresh(): boolean {
  return refreshEnabled;
}

/** 清空实时价格内存缓存（设置页「清除缓存」） */
export function resetLivePrices(): void {
  Object.keys(prices).forEach((k) => {
    delete prices[k];
  });
  emit();
}

/* ------------------------------------------------------------------ *
 * 行情时钟 —— 对应原型 `tickClock()` / `data-clock`
 * ------------------------------------------------------------------ */

/** 格式化为 `MM-DD HH:mm:ss` */
export function formatClock(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/** 格式化为 `HH:mm` */
export function formatHm(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * 订阅行情时钟（每秒刷新）。
 *
 * ⚠️ **2026-11-19** —— **不可见时暂停**。
 *
 * 这个 Hook 的作用是「每秒强制重渲染一次」，让页面的时钟走动。
 * ⚠️ 一级 Tab 页现在**常驻挂载**（不卸载）⇒ 5 个页面同时挂载时
 *    会有 5 个每秒定时器同时跑 ⇒ 浪费 CPU + 每秒 5 次重渲染。
 * ⇒ 不可见时**不启动定时器**（`useTabVisible` 返回 `false`）。
 *
 * ⚠️ 二级页（`Stack.Screen`）不在 `TabVisibleProvider` 里 ⇒ 默认 `true` ⇒ 行为不变。
 */
export function useMarketClock(): string {
  const [, force] = useState(0);
  const visible = useTabVisible();
  useEffect(() => {
    /** ⚠️ 不可见 ⇒ 不跑定时器（切回可见时会自动重启） */
    if (!visible) return undefined;
    const id = setInterval(() => force((v) => v + 1), 1000);
    return () => clearInterval(id);
  }, [visible]);
  return formatClock(new Date());
}

/* ------------------------------------------------------------------ *
 * 单标的行情订阅
 * ------------------------------------------------------------------ */

export interface LiveQuote {
  /** 最新价 */
  p: number;
  /** 昨收 */
  prev: number;
  /** 涨跌额 */
  change: number;
  /** 涨跌幅（%） */
  pct: number;
  /** 方向 */
  dir: 'up' | 'down' | 'flat';
  /** 原始静态行情 */
  raw: Quote;
}

/** 订阅单个标的的实时行情 */
export function useLiveQuote(code: string): LiveQuote {
  useSyncExternalStore(subscribe, getVersion, getVersion);
  /**
   * ⭐⭐⭐ **2026-11-30** —— **按需推送：自动登记该标的的实时价需求**。
   *
   * ## 为什么
   *
   * 原来 App 订阅**整个市场**（实测 `ws sub: 20868 codes`）
   * ⇒ 服务端每 200ms 发一帧含 ~2441 项的 JSON（**~500 KB/帧**）
   * ⇒ 手机每 200ms parse 500 KB ⇒ **打开 App 超 10 秒就卡死**。
   *
   * ## 修法
   *
   * 组件用实时价 ⇒ 登记需求 ⇒ 服务端**只推这个 code**。
   * 组件卸载 ⇒ 需求自动注销 ⇒ 退订。
   *
   * ⇒ 全站只有 `useLiveQuote` / `usePriceTick` 取实时价
   * ⇒ 在这里登记 ⇒ **一处改动，全站生效，且不会漏**。
   *
   * ⚠️ **指数不登记** —— 指数行情由 `/market/indices` 提供（HTTP），不走推送。
   */
  useEffect(() => {
    if (!code) return;
    const raw0 = findQuote(code);
    /** 指数位不订阅推送（`/market/indices` 已覆盖）⇒ 省流量 */
    if (raw0?.idx) return;
    return demandLive(code);
  }, [code]);
  /**
   * ⚠️ 用 `findQuote()`：行业板块的成分股不在主行情表 `QUOTES` 里
   *   （见 `src/data/sectorStocks.ts`）。
   */
  const raw = findQuote(code);
  /**
   * ⭐⭐⭐ **2026-11-28（P0）—— 指数**一律读静态表**，不读实时价格表。
   *
   * ⚠️ `prices`（实时价格表）是 **代码维度**的，而 A 股指数 `SH` 与
   *    美股 ETF `SH`（做空标普500）**代码相同** ⇒ 一旦 ETF 的价格
   *    进了 `prices['SH']`，指数卡就会显示 ETF 的点位。
   *
   * ⇒ 指数位（`raw?.idx`）⇒ 只用 `QUOTES` 里的值
   *    （指数行情由 `/market/indices` 单独灌入，权威且不与个股冲突）。
   */
  const p = raw?.idx ? (raw.p ?? 0) : (prices[code] ?? raw?.p ?? 0);
  const prev = raw?.prev ?? p;
  /**
   * ⚠️ **2026-11-13** —— 涨跌幅用 `calcChange()`（**优先后端 `change` 涨跌额**）。
   *   （后端 `prev` 对 CN/HK 是错的，自算会让涨跌幅恒为 0 ⇒ 显示灰色）
   */
  const { change, pct } = calcChange(p, prev, raw?.change);
  return {
    p,
    prev,
    change,
    pct,
    dir: direction(change),
    raw: raw ?? ({} as Quote),
  };
}

/**
 * 订阅价格变化并返回「变化标记」。
 * 用于触发 `.flash` 动画（价格刷新时闪一下）。
 */
export function usePriceTick(code: string): number {
  const { p } = useLiveQuote(code);
  const last = useRef(p);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (p !== last.current) {
      last.current = p;
      setTick((t) => t + 1);
    }
  }, [p]);
  return tick;
}

/** 批量订阅：返回 code → 最新价 的映射 */
export function useLivePriceMap(codes: string[]): Record<string, number> {
  const v = useSyncExternalStore(subscribe, getVersion, getVersion);
  /**
   * ⭐⭐⭐ **2026-11-30** —— **按需推送：批量登记**（跑马灯 / 榜单等）。
   *
   * 批量取价的场景（`useLivePriceMap`）**没有**逐个走 `useLiveQuote`
   * ⇒ 必须在这里**一次性登记**这批 code ⇒ 否则收不到推送。
   */
  useEffect(() => {
    const releases: Array<() => void> = [];
    for (const c of codes) {
      if (!c) continue;
      /** 指数不订阅推送（`/market/indices` 已覆盖） */
      if (QUOTES[c]?.idx) continue;
      releases.push(demandLive(c));
    }
    return () => {
      for (const r of releases) r();
    };
  }, [codes]);
  return useCallback(() => {
    const map: Record<string, number> = {};
    codes.forEach((c) => {
      /** ⚠️ **2026-11-28（P0）—— 指数只读静态表**（防 ETF 同码串台） */
      const q = QUOTES[c];
      map[c] = q?.idx ? (q.p ?? 0) : (prices[c] ?? q?.p ?? 0);
    });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codes, v])();
}

/**
 * ⚠️ **行情版本号**（2026-11-12 新增）。
 *
 * ## 为什么需要
 *
 * `applyRemoteQuotes()`（`src/api/remoteCache.ts`）会**原地改写**
 * `QUOTES` / `ALL_QUOTES`（后端真实价覆盖静态假价）。
 *
 * 但组件里的 `useMemo` 若只依赖 `[cur]` / `[keyword]` 等**不随行情变化**的量，
 * ⇒ 后端数据到达后 **memo 不会重算** ⇒ 页面仍显示**静态假价**
 * （实测「我的资产」页茅台显示 `1458.37`，而后端真实价是 `1439.00`）。
 *
 * ⇒ 把本 Hook 返回的版本号加进 `useMemo` 依赖数组即可。
 *
 * ```ts
 * const v = useQuotesVersion();
 * const rows = useMemo(() => ..., [cur, v]);
 * ```
 */
export function useQuotesVersion(): number {
  return useSyncExternalStore(subscribe, getVersion, getVersion);
}
