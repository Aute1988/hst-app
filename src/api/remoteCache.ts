/**
 * 远程数据缓存 —— 后端数据的**单一真源**
 *
 * ## 为什么要有这一层
 *
 * 全站有 **41 处**直接读 `QUOTES[code]`、**34 处**调 `findQuote(code)`。
 * 若逐页改写成 `await fetchQuotes()`，改动面极大且容易漏。
 *
 * ⇒ 采取「**运行时覆盖静态表**」策略：
 * 后端数据拉回来后，**原地写入 `QUOTES` / `ALL_QUOTES`**，
 * 所有既有读取点**零改动**即拿到真实数据。
 *
 * ## 数据流
 *
 * ```
 * 页面 useRemoteData('CN')
 *   → fetchQuotes('CN')         （src/api/market.ts）
 *   → applyRemoteQuotes(list)   （本文件）
 *   → Object.assign(QUOTES, …)  （src/data/quotes.ts）
 *   → 所有 QUOTES[code] / findQuote(code) 自动返回真实数据
 * ```
 *
 * ## 静态数据兜底 —— **已彻底移除（2026-11-12）**
 *
 * 之前本文件声称「后端未覆盖到的代码保留静态值」⇒ 后端没返回的标的
 * 会显示**写死的演示价**（茅台 1458.37 / 腾讯 612.19 …），联调时无法分辨真假。
 *
 * ⇒ 现在 `QUOTES` **初始为空**，只有后端返回的标的才会进表。
 *    后端没有 ⇒ 页面显示 `--`（诚实空状态）。
 */
import { QUOTES, ALL_QUOTES } from '../data/quotes';
import {
  WALLET,
  WALLET_USDT,
  WALLET_FROZEN,
  WALLET_WITHDRAWABLE,
  WALLET_PENDING_SETTLE,
  WALLET_SETTLE_AT,
  SETTLE_RULES,
  HOLDINGS,
  HOLDING_LOCKS,
  HOLDING_SUMMARY,
  WALLET_PNL,
  FXR,
  FX_STATUS,
  bumpFundsVersion,
} from '../data/funds';
import {
  registerBackendQuote,
  hasBackendCodes,
  getBackendCodes,
  getBackendStockCodes,
  getBackendIndexCodes,
} from '../data/backendUniverse';
import {
  setLivePrices,
  markRemotePricesReady,
  isPushAuthoritative,
  getLivePrice,
  getLivePrev,
  protectIndexCode,
  notifyQuoteCodes,
} from '../hooks/useLiveQuotes';
import type { Quote } from '../types/market';
import type { ApiWalletPnl } from './types';
import { normalizeDigits } from '../utils/format';
import { recordSnapshotTs } from './snapshotClock';

/* ------------------------------------------------------------------ *
 * 远程行情覆盖
 * ------------------------------------------------------------------ */

/** 已被远程数据覆盖的代码集合 */
const overridden = new Set<string>();

/**
 * ⚠️ **后端标的清单**（2026-11-12）。
 *
 * 后端行情拉回来后，把**代码**登记进 `src/data/backendUniverse.ts`。
 * 列表类页面（交易大厅 / 榜单 / 选股器 / 搜索建议 / 两融 / 大宗交易 …）
 * 改用 `backendUniverse` 作为标的清单 ⇒ **只显示后端真实有的标的**。
 *
 * ⚠️ **不再有静态兜底表** —— 后端不可用时页面显示**空列表**，
 *    而不是编一批不存在的标的 + 假价格。
 */
export {
  registerBackendQuote,
  hasBackendCodes,
  getBackendCodes,
  getBackendStockCodes,
  getBackendIndexCodes,
};

/**
 * ⭐ **判断「后端行情与当前静态表相比有没有实质变化」**（2026-11-16）。
 *
 * ## 用途
 *
 * `applyRemoteQuotes()` 每轮轮询都会跑一遍（3 个市场 ≈ 600 只标的）。
 * 如果每次都重建 `Quote` 对象 ⇒
 * - 600 次无谓的堆分配（GC 压力 ⇒ 掉帧）；
 * - `QUOTES[code]` 换成新对象 ⇒ `React.memo` 的 `quote` prop 全部失效
 *   ⇒ **整页重渲染**（即使数据一个字都没变）。
 *
 * ⇒ 先比一遍「关键字段」，没变就**跳过重建**。
 *
 * ## 比哪些字段
 *
 * 只比**会影响显示**的字段：
 * `p` / `prev` / `change` / `volume` / `amount` / `turnover` / `marketCap` /
 * `mktCap` / `pe` / `avg` / `open` / `high` / `low` / `name` / `mkt` / `exch` /
 * `d` / `idx` / `live` / `activeBuy` / `activeSell`。
 *
 * ⚠️ **没变化的字段**也算「没变」—— 只要**有变化的字段**集合为空，就算没变。
 */
const WATCHED_KEYS = [
  'p',
  'prev',
  'change',
  'volume',
  'amount',
  'turnover',
  'marketCap',
  'mktCap',
  'pe',
  'avg',
  'open',
  'high',
  'low',
  'name',
  'mkt',  'exch',
  'd',
  'idx',
  'live',
  'activeBuy',
  'activeSell',
] as const;

/**
 * ⭐⭐⭐ **2026-11-28** —— **「腾讯增强字段」清单**。
 *
 * ## 为什么单独列一张表
 *
 * 后端 `/market/quotes` 有**两种模式**：
 *
 * | 模式 | 请求 | 腾讯增强 | 覆盖标的 |
 * |---|---|---|---|
 * | **全市场** | `?market=CN` | ❌ **不爬**（2 万个标的会打爆腾讯） | 全部 |
 * | **按需精确** | `?codes=xxx` | ✅ **爬 + 落库**（TTL 5 分钟） | 仅该标的 |
 *
 * ⇒ **只有「按需精确」才会带上下面这些字段**：
 *
 * ```
 * marketCap / mktCap / floatMarketCap / totalShares / floatShares
 * turnover / activeBuy / activeSell / activeNet
 * ```
 *
 * ⇒ 全市场轮询回来的数据**没有**它们 ⇒ 若直接重建 `Quote` 对象
 *    ⇒ 详情页刚拿到市值 / 主动买卖，几秒后又被清空（显示 `--`）。
 *
 * ⇒ **规则**：这些字段本轮缺失时，保留上一轮（详情页写入的）值。
 */
const ENRICHED_KEYS = [
  'marketCap',
  'mktCap',
  'floatMarketCap',
  'totalShares',
  'floatShares',
  'turnover',
  'turnover_rate',
  'activeBuy',
  'activeSell',
  'activeNet',
  'pe',
] as const;

/**
 * ⭐⭐⭐ **2026-11-29** —— **「本轮缺失 ⇒ 保留旧值」的字段全集**。
 *
 * ## 为什么扩展
 *
 * 全市场轮询现在走后端 **`light=1`**（只返回列表页必要字段）⇒
 * `volume` / `amount` / `avg` / `open` / `high` / `low` / `exch` **本轮都没有**。
 *
 * ⚠️ 若不处理，**详情页刚拿到的成交额 / 开盘价会在 5 秒后被清空**（显示 `--`），
 *    而且每次轮询都会因「字段变了」重建 `Quote` 对象 ⇒ **整页重渲染**。
 *
 * ## 规则
 *
 * 这些字段**本轮缺失**时：
 * 1. 保留 `base`（上一轮）的值；
 * 2. 视为「**没有实质变化**」⇒ 不重建对象（不触发重渲染）。
 *
 * ⚠️ 本轮**有值**时仍以后端为准（保证能刷新）。
 */
const PRESERVED_IF_MISSING = [
  ...ENRICHED_KEYS,
  'volume',
  'amount',
  'avg',
  'open',
  'high',
  'low',
  'exch',
  'mkt',
  'name',
] as const;

/** 字段是否属于「本轮缺失 ⇒ 保留旧值」 */
function preservedIfMissing(k: string): boolean {
  return (PRESERVED_IF_MISSING as readonly string[]).includes(k);
}

function quoteUnchanged(base: Quote, next: Quote): boolean {
  for (const k of WATCHED_KEYS) {
    const a = (base as unknown as Record<string, unknown>)[k];
    const b = (next as unknown as Record<string, unknown>)[k];
    /**
     * ⭐⭐⭐ **2026-11-29** —— **「本轮缺失 ⇒ 视为没变」**。
     *
     * 全市场轮询走 `light=1` ⇒ 很多字段本轮**根本没有**
     * （`volume` / `amount` / `avg` / `open` / `high` / `low` / `exch` …）
     * ⇒ 若按「`undefined` vs 有值 = 有变化」判定
     * ⇒ 每轮轮询都会重建 `Quote` 对象 ⇒ **整页重渲染**（性能退化）。
     *
     * ⇒ 这些字段缺失时**保留旧值**（见 `PRESERVED_IF_MISSING` 的合并逻辑）
     *    ⇒ 这一轮**没有实质变化** ⇒ 直接跳过重建。
     */
    if (
      (b === undefined || b === null || b === '') &&
      preservedIfMissing(k)
    ) {
      continue;
    }
    /**
     * ⚠️ **空值等价规则** ——
     * 后端某轮少返回一个字段（`undefined`）时，
     * 之前会把它清空（`merged` 里不保留）⇒ 视为**有变化**（要重建）。
     * 这里保持同样口径：`undefined` vs `undefined` 才算相等。
     */
    if (a === b) continue;
    /**
     * ⚠️ **数字 0 与 `undefined` 的等价** ——
     * `merged` 的构造规则里，「后端返回 0 且静态有非 0 值」会**跳过**该字段
     * ⇒ `merged[k]` 保持静态旧值 ⇒ 与后端的 0 **不等价**。
     * 这种情况下「有变化」⇒ 触发重建（逻辑正确，只是多一次渲染）。
     */
    if (typeof a === 'number' && typeof b === 'number' && a === b) continue;
    return false;
  }
  return true;
}

/**
 * ⭐⭐ **2026-11-26** —— 判断「除价格外，其余字段是否都没变」。
 *
 * ## 为什么
 *
 * 推送优先窗口内，`base.p`（推送价）**必然**与快照的 `q.p` 不同
 * ⇒ `quoteUnchanged()` 永远返回 `false` ⇒
 * 每轮轮询都**重建** `Quote` 对象 ⇒ `React.memo` 全部失效 ⇒ **整页重渲染**。
 *
 * ⇒ 这里**排除价格字段**（`p` / `prev`）再比一次：
 *    其余字段都没变 ⇒ 只需同步价格，不重建对象（省掉无谓渲染）。
 */
function quoteUnchangedExceptPrice(base: Quote, next: Quote): boolean {
  for (const k of WATCHED_KEYS) {
    /** ⚠️ 价格字段由推送负责，不参与比较 */
    if (k === 'p' || k === 'prev') continue;
    const a = (base as unknown as Record<string, unknown>)[k];
    const b = (next as unknown as Record<string, unknown>)[k];
    if (a === b) continue;
    if (typeof a === 'number' && typeof b === 'number' && a === b) continue;
    return false;
  }
  return true;
}

/**
 * 把后端行情写入静态表。
 *
 * ⚠️ **只覆盖「后端确实返回了值」的字段** —— 后端未提供的字段
 * （如 `sector` / `weight`）保留静态值，避免把静态数据清空。
 */
export function applyRemoteQuotes(list: Quote[]): number {
  let n = 0;
  /**
   * ⚠️ **同步写入实时价格表**（2026-11-12）。
   *
   * `useLiveQuotes` 的价格表 `prices` **优先级高于静态表** ⇒
   * 只改静态表的话，页面显示的还是旧价格（甚至被随机跳动覆盖）。
   * ⇒ 这里一并写入 `prices`，并标记「已拿到后端真实价」⇒ 本地随机跳动停用。
   */
  const priceMap: Record<string, number> = {};
  /**
   * ⭐⭐⭐ **2026-11-30 P0** —— **重建了 `Quote` 对象的 code 列表**。
   *
   * ## 为什么需要单独记
   *
   * `QUOTES[code]` 被换成**新对象** ⇒ 那些 `useLiveQuote(code)` 的
   * 订阅者**必须**重渲染（他们读的 `quote` 字段变了）
   * ⇒ 但「按 code 通知」只在 `setLiveQuotes` / `setLivePrices` 里发。
   *
   * ⇒ 这里显式收集 ⇒ 函数末尾调 `notifyQuoteCodes(rebuilt)`。
   */
  const rebuilt: string[] = [];
  /**
   * ⭐⭐ **2026-11-26** —— **推送优先**：最近收到过推送的标的，
   *    不用 HTTP 快照覆盖价格。
   *
   * ## 为什么
   *
   * 后端 HTTP 快照有 **~30 秒缓存**（实测 2.5 分钟只变一次），
   * 而 Socket 推送是**秒级**的 ⇒
   * 若无条件覆盖 ⇒ 推送写进的新价**立刻被旧快照冲掉**
   * ⇒ 用户看到的还是「半天不动」，
   *    甚至**在两个值之间来回跳**（实测沪深300 在 3896.05 / 3883.24 之间反复切）。
   *
   * ⇒ 推送优先窗口内（90 秒 > 后端缓存周期）⇒ 价格以推送为准。
   *
   * ⚠️ **只跳过「价格」**，其余字段（成交额 / 换手率 / 名称 …）照常写入
   *    ⇒ 后端快照在**非价格维度**上仍能补全数据。
   */
  for (const q of list) {
    if (!q?.code) continue;
    /**
     * ⭐⭐⭐ **2026-11-28 修复（P0）—— **防止「串台」覆盖指数行情**。
     *
     * ## 症状
     * 上证指数卡片显示 **「做空标普 500 ETF - ProShares」**（`34.01`），
     * 真实上证指数应是 `3606.49`。
     *
     * ## 根因
     * 美股 ETF 的 ticker 就是 **`SH`**（ProShares Short S&P 500 ETF）
     * ⇒ 后端代码 `gb_sh` ⇒ 适配层曾把它映射成前端代码 `SH`
     * ⇒ **与 A 股指数代码 `SH` 正面冲突** ⇒
     *   `QUOTES['SH']` 被 ETF 行情**覆盖** ⇒ 串台。
     *
     * ## 这里的兜底
     * 即使适配层漏判，**只要目标代码当前是指数，而进来的行情不是指数**
     * ⇒ **拒绝覆盖** ⇒ 指数行情不会被个股/ETF 顶掉。
     *
     * ⚠️ 反向也成立：指数行情**可以**覆盖同名个股（不会发生，但保持幂等）。
     */
    const existing = ALL_QUOTES[q.code];
    if (existing?.idx && !q.idx) {
      /** ⚠️ 指数位 ⇒ 只更新**非指数**的展示字段？还是干脆跳过？ */
      /**
       * 保守做法：**整条跳过**。
       * ⇒ 指数行情由 `/market/indices` 单独灌入（见 `applyRemoteIndices`），
       *    这里跳过可确保指数不会被个股行情污染。
       */
      continue;
    }
    /**
     * ⭐⭐⭐ **2026-11-28（P0）—— 登记「指数位」到实时价格表**。
     *
     * ⚠️ 上面那个 `continue` **只挡了 `QUOTES`（静态表）**，
     *    挡不住 `prices`（实时价格表）——
     *    而 `IndexCard` 用的 `useLiveQuote(code)` **读的就是 `prices`**！
     *
     * ⇒ 这里把指数代码登记进「受保护集合」
     *    ⇒ `useLiveQuotes` 写 `prices` 时会拒绝非指数行情覆盖指数位。
     */
    if (q.idx) protectIndexCode(q.code);
    /**
     * ⭐⭐ **2026-11-28** —— **记录「快照截止时刻」**。
     *
     * 后端 `/market/quotes` 的 `t` 是**数据产生时刻**（实测稳定不变）
     * ⇒ 休市日用它算「数据截止日」（见 `src/utils/marketHoliday.ts`）。
     */
    if (q.mkt) recordSnapshotTs(q.mkt, q.t);
    /**
     * ⚠️ 登记到后端标的清单（含指数判定）。
     *
     * 后端 `/market/quotes` **不返回 `idx` 标记**
     * ⇒ `api/market.ts` 的 `toQuote()` 已按**已知指数代码全集**打上 `idx: true`，
     *    这里直接用 `q.idx` 即可。
     */
    registerBackendQuote(q, !!q.idx);
    /** ⚠️ 推送优先 ⇒ 该标的的**价格**不从快照取 */
    const pushWins = isPushAuthoritative(q.code);
    const base = ALL_QUOTES[q.code];
    if (!base) {
      // 新标的（后端有、静态表没有）⇒ 直接写入
      /**
       * ⭐⭐ **2026-11-26** —— 推送优先：新标的也要用**推送价**（若已有）。
       *
       * 否则会出现「静态表里是旧快照价、实时表里是推送新价」
       * ⇒ 两个页面显示**不一样的价**（用户反馈「对不上价格」）。
       */
      const liveP = pushWins ? getLivePrice(q.code) : undefined;
      const livePrev = pushWins ? getLivePrev(q.code) : undefined;
      const merged0: Quote =
        liveP !== undefined
          ? { ...q, p: liveP, prev: livePrev ?? q.prev }
          : q;
      QUOTES[q.code] = merged0;
      ALL_QUOTES[q.code] = merged0;
      overridden.add(q.code);
      if (Number.isFinite(merged0.p) && !pushWins) priceMap[q.code] = merged0.p;
      rebuilt.push(q.code);
      n++;
      continue;
    }
    /**
     * ⭐ **2026-11-16 性能 —— 字段没变就跳过重建**。
     *
     * ## 为什么
     *
     * 原来每轮轮询都会为**每只标的**新建一个 `merged` 对象
     * （3 个市场 ≈ 600 个）⇒
     * ① 大量无谓的堆分配 ⇒ GC 压力 ⇒ **滚动掉帧**；
     * ② `QUOTES[code]` 被换成**新对象** ⇒ 所有 `React.memo` 的
     *    `quote` prop **全部失效** ⇒ **整页重渲染**。
     *
     * ⭐ 实测后端快照 60 秒内价格**完全不变** ⇒
     *   4 秒一轮的轮询里，**绝大部分轮次其实什么都没变** ⇒
     *   跳过重建 = 直接省掉 95% 的无谓渲染。
     */
    if (quoteUnchanged(base, q) || (pushWins && quoteUnchangedExceptPrice(base, q))) {
      /** 没变 ⇒ 只同步价格（写进 `prices` 表），不重建对象 */
      if (Number.isFinite(q.p) && !pushWins) priceMap[q.code] = q.p;
      continue;
    }
    /**
     * ⚠️ **2026-11-12：后端覆盖的标的** —— **只保留后端值 + 结构性元信息**，
     * **不再继承静态表的「编造数值」**。
     *
     * 之前是 `{ ...base }` 全量继承 ⇒ 后端 `/market/quotes` 没返回的字段
     * （`volume` / `amount` / `marketCap` / `mktCap` / `pe` / `turnover` / `avg` /
     *  `open` / `high` / `low`）会**继续显示静态假值**
     * （例：600519 静态 `成交量 5474000` / `市值 4521亿` / `市盈率 22.16`）。
     *
     * ⇒ 现在：这些字段一律置 `undefined` ⇒ 页面显示 `--`（诚实空状态）。
     *    仅保留**结构性**字段（`mkt` / `exch` / `d` / `idx` / `live`）。
     */
    const merged: Quote = {
      code: q.code,
      name: q.name,
      mkt: q.mkt ?? base.mkt,
      exch: q.exch ?? base.exch,
      /**
       * ⭐⭐ **2026-11-26** —— **推送优先**：`p` / `prev` 保留推送的值。
       *
       * `base` 已被 `setLiveQuotes()` 写入推送的**最新价 + 准确昨收**
       * ⇒ 快照的 `p`（可能是 30 秒前的旧价）**不能**覆盖它。
       */
      p: pushWins ? (getLivePrice(q.code) ?? base.p) : q.p,
      prev: pushWins ? (getLivePrev(q.code) ?? base.prev) : q.prev,
      /**
       * ⚠️ **2026-11-13** —— **必须透传后端 `change`**。
       *
       * ⚠️ 口径（2026-11-14 实测复核）：`/market/quotes` 的 `change`
       *   在 **CN/HK 是涨跌幅 %**，**US 不可用** ⇒ 换算统一在
       *   `src/utils/format.ts` 的 `calcChange()` 里做（页面勿直接用）。
       *
       * 后端 `prev` 不可信（CN/HK 100% `p == prev`），
       * 涨跌幅只能靠 `change` ⇒ 漏了它页面涨跌幅会恒为 0（灰色）。
       */
      change: q.change,
      // ⚠️ `d` = **小数位数**（契约字段）⇒ 夹紧，防后端口径错误导致 `toFixed` 抛错
      d: normalizeDigits(q.d ?? base.d),
      idx: q.idx ?? base.idx,
      live: q.live ?? base.live,
    };
    for (const [k, v] of Object.entries(q)) {
      if (v === undefined || v === null || v === '') continue;
      /**
       * ⭐⭐ **2026-11-26** —— **推送优先**：快照的价格**不覆盖**推送的价。
       *
       * `merged.p` / `merged.prev` 已经取的是推送值（见上）⇒
       * 这里必须**跳过**快照的 `p` / `prev`，否则又把它们盖回去了。
       */
      if (pushWins && (k === 'p' || k === 'prev')) continue;
      /**
       * ⚠️ **价格类字段（`p` / `prev`）不做「0 保护」**（2026-11-12）。
       *
       * 旧逻辑：后端返回 `p: 0` 而静态有值 ⇒ 保留静态价。
       * ⇒ 但后端对港股/美股某些标的确实返回 `p: 0`（如 `HSI` / `HSTECH` / `gb_brk.a`），
       *    此时保留静态价 = **显示假的静态价**，比显示 0 更糟。
       *
       * ⇒ 价格字段一律以**后端为准**（0 就显示 0）；
       *    只有「成交量 / 成交额 / 市值」这类后端可能不填的展示字段才保留静态兜底。
       */
      if (
        typeof v === 'number' &&
        v === 0 &&
        base[k as keyof Quote] !== 0 &&
        k !== 'p' &&
        k !== 'prev' &&
        k !== 'd'
      ) {
        continue;
      }
      (merged as unknown as Record<string, unknown>)[k] = v;
    }
    /**
     * ⭐⭐⭐ **2026-11-28 修复（P0）—— 保留「腾讯增强字段」不被轮询覆盖。
     *
     * ## 症状
     *
     * 详情页首次加载时，市值 / 主动买入 / 主动卖出 / 换手率 / 股本 **都有值**
     * （`GET /market/quotes?codes=xxx` 走了腾讯增强）
     * ⇒ 但**几秒后**市场页的全市场轮询（`GET /market/quotes?market=CN`，
     *    **不带 `codes=`** ⇒ 后端**不做**腾讯增强）回来
     * ⇒ `merged` 重建 ⇒ 这些字段**全部消失** ⇒ 页面又变回 `--`。
     *
     * 实测：`bj920298` 详情页「市值 `--`」「主动买入 `--`」「主动卖出 `--`」
     *    （而接口直查其实有 `mktCap: "75.12亿"` / `activeBuy: 2833600`）。
     *
     * ## 修法
     *
     * 这些字段**只有「按需精确查询」才会有** ⇒ 全市场轮询不会更新它们
     * ⇒ 若本轮 `q` 没有、而 `base`（上一轮详情页写入的）有 ⇒ **保留 base 的值**。
     *
     * ⚠️ 只保留**「本轮缺失」**的字段；本轮有值时仍以后端为准（保证能刷新）。
     *
     * ⭐⭐⭐ **2026-11-29** —— 范围扩大到 `PRESERVED_IF_MISSING`
     *    （含 `volume` / `amount` / `avg` / `open` / `high` / `low` / `exch`）
     *    ⇒ 全市场轮询走 `light=1` 时，**详情页的成交额 / 开盘价不会被清空**。
     */
    for (const k of PRESERVED_IF_MISSING) {
      const cur = (merged as unknown as Record<string, unknown>)[k];
      if (cur !== undefined && cur !== null && cur !== '') continue;
      const old = (base as unknown as Record<string, unknown>)[k];
      if (old === undefined || old === null || old === '') continue;
      (merged as unknown as Record<string, unknown>)[k] = old;
    }
    QUOTES[q.code] = merged;
    ALL_QUOTES[q.code] = merged;
    overridden.add(q.code);
    if (Number.isFinite(merged.p) && !pushWins) priceMap[q.code] = merged.p;
    rebuilt.push(q.code);
    n++;
  }
  // 同步到实时价格表（让页面立刻显示后端真实价）
  if (Object.keys(priceMap).length) {
    /**
     * ⚠️ **2026-11-26** —— 这里**必须**用 `setLivePrices`（只写价格），
     *    **不能**用 `setLiveQuotes`（会写 `prev`）。
     *
     * 原因：HTTP 快照的 `prev` 对 CN/HK **不可信**（`p == prev`）⇒
     * 写进去会把推送带来的**准确昨收**覆盖成错的 ⇒ 涨跌幅反而变错。
     *
     * ⚠️ 推送优先窗口内的标的**不会**进 `priceMap`
     *    ⇒ 它们的推送价不会被这里覆盖。
     */
    setLivePrices(priceMap);
    markRemotePricesReady();
  }
  /**
   * ⭐⭐⭐ **2026-11-30 P0** —— 通知「这些 code 的 `Quote` 对象被重建了」。
   *
   * ⇒ 订阅了它们的组件会重渲染（读到新字段）。
   */
  if (rebuilt.length) notifyQuoteCodes(rebuilt);
  return n;
}

/** 某代码是否已被远程数据覆盖 */
export function isOverridden(code: string): boolean {
  return overridden.has(code);
}

/** 已覆盖的代码数量 */
export function overriddenCount(): number {
  return overridden.size;
}

/* ------------------------------------------------------------------ *
 * 远程资金数据（钱包 / 持仓 / 汇率）
 * ------------------------------------------------------------------ */

/**
 * 写入后端钱包余额。
 *
 * ⚠️ **2026-11-12 修复（P0）** —— 原实现写的是 `WALLET[cur] = w.total`
 *    （总额）⇒ **冻结中的资金也能被拿去下单**（后端会返 `42201 可用资金不足`）。
 *    ⇒ 现在写入 **`available`**（可用余额），与「可用资金」口径一致。
 *
 * ⚠️ **USDT 余额** —— 后端 `wallets[]` 里有独立的 USDT 钱包，
 *    而前端 `WALLET` 只有 3 个币种 ⇒ 原实现 `if (!(cur in WALLET)) continue;`
 *    直接把 USDT 余额**丢弃**（提现 / 兑换页显示 USDT 可用 0）。
 *    ⇒ 现在 USDT 单独存到 `WALLET_USDT`（不混入 USD，避免与真 USD 余额混淆）。
 *
 * ⭐⭐ **2026-11-19** —— 同时写入**账户总盈亏**（后端 `data.pnl`）。
 *
 * ⚠️ 之前「总盈亏」只取 `positions.summary.profit`
 *    ⇒ 那只是**浮动盈亏**，**不含卖出已兑现的部分** ⇒ 数字严重偏小。
 * ⇒ 现在以 `pnl`（浮动 + 已实现）为准，见 `WALLET_PNL` / `walletTotalPnl()`。
 */
export function applyRemoteWallet(
  wallets: {
    currency: string;
    total: number;
    available: number;
    frozen: number;
    /** ⭐ v2.8：T+1 在途资金（已卖出未交收） */
    pendingSettle?: number;
    /**
     * ⭐⭐⭐ **2026-11-26** —— 后端**权威可取资金**（= 余额，**不含在途**）。
     *
     * 后端口径（用户 2026-11-26 定义，实测 `api.hoor8.cn` CNY）：
     * ```
     * total        = 在途 + 可取 + 冻结
     * available    = 余额 + 在途      ← 买入用
     * withdrawable = 余额             ← 提现用
     * ```
     */
    withdrawable?: number;
    /** ⭐ v2.8：在途交收时间（毫秒时间戳） */
    settleAt?: number | null;
    /** ⭐ v2.8：在途笔数 */
    settleCount?: number;
  }[],
  /** ⭐⭐ 2026-11-19：账户总盈亏（后端 `data.pnl`） */
  pnl?: ApiWalletPnl | null,
): void {
  /** 先全部归零 —— 后端少返回某个币种时，前端不能残留上一次的旧值 */
  WALLET.CNY = 0;
  WALLET.HKD = 0;
  WALLET.USD = 0;
  WALLET_USDT.v = 0;
  /**
   * ⚠️ **2026-11-14 P2-2** —— 冻结金额也要归零并回填
   *   （「可取资金 = 可用 − 冻结」，见 `walletWithdrawable()`）。
   */
  WALLET_FROZEN.CNY = 0;
  WALLET_FROZEN.HKD = 0;
  WALLET_FROZEN.USD = 0;
  /**
   * ⭐⭐ **2026-11-26** —— 后端权威「可取资金」也要归零并回填。
   *
   * ⚠️ 旧口径是前端自己算 `available − frozen`，但后端 `available`
   *   现在**已含在途** ⇒ 那样算会**多算在途** ⇒ 可取金额偏大。
   * ⇒ 现在直接用后端 `wallets[].withdrawable`（= 余额）。
   */
  WALLET_WITHDRAWABLE.CNY = 0;
  WALLET_WITHDRAWABLE.HKD = 0;
  WALLET_WITHDRAWABLE.USD = 0;
  /** ⭐ v2.8：在途交收金额 / 时间也要归零 */
  WALLET_PENDING_SETTLE.CNY = 0;
  WALLET_PENDING_SETTLE.HKD = 0;
  WALLET_PENDING_SETTLE.USD = 0;
  WALLET_SETTLE_AT.CNY = 0;
  WALLET_SETTLE_AT.HKD = 0;
  WALLET_SETTLE_AT.USD = 0;

  for (const w of wallets) {
    const cur = String(w.currency ?? '').toUpperCase();
    const avail = Number.isFinite(w.available) ? w.available : 0;
    if (cur === 'USDT') {
      WALLET_USDT.v = avail;
      continue;
    }
    if (cur !== 'CNY' && cur !== 'HKD' && cur !== 'USD') continue;
    WALLET[cur] = avail;
    /** ⚠️ 后端 `frozen` = 挂单冻结的资金 */
    WALLET_FROZEN[cur] = Number.isFinite(w.frozen) ? w.frozen : 0;
    /**
     * ⭐⭐ **2026-11-26** —— 后端权威可取资金（= 余额，**不含在途**）。
     *
     * ⚠️ 不再由前端算 `available − frozen`（那样会把在途算进去）。
     */
    WALLET_WITHDRAWABLE[cur] = Number.isFinite(w.withdrawable) ? (w.withdrawable as number) : 0;
    /** ⭐ v2.8：T+1 在途资金 */
    WALLET_PENDING_SETTLE[cur] = Number.isFinite(w.pendingSettle)
      ? (w.pendingSettle as number)
      : 0;
    /** ⭐ v2.8：在途交收时间 */
    WALLET_SETTLE_AT[cur] = Number.isFinite(w.settleAt) ? (w.settleAt as number) : 0;
  }

  /**
   * ⭐⭐ **2026-11-19** —— 写入**账户总盈亏**（后端 `data.pnl`）。
   *
   * ## 口径
   *
   * - `total` = `floating`（浮动）+ `realized`（已实现，已扣手续费）；
   * - `floatByCcy` → 分币种浮动盈亏；
   * - `realizedByCcy` / `byCcy` → 分币种已实现盈亏（取 `net`，已扣费）。
   *
   * ⚠️ 后端没给 `pnl` ⇒ 全部归零（保持 `trusted:false`），
   *    前端会退回 `positions.summary` 的浮动盈亏。
   */
  WALLET_PNL.floating = numOf(pnl?.floating);
  WALLET_PNL.realized = numOf(pnl?.realized);
  WALLET_PNL.total = numOf(pnl?.total);
  WALLET_PNL.floatingCNY = numOf(pnl?.floatingCNY);
  WALLET_PNL.realizedCNY = numOf(pnl?.realizedCNY);
  WALLET_PNL.totalCNY = numOf(pnl?.totalCNY);
  WALLET_PNL.trusted = pnl?.trusted === true;
  /** ⚠️ 后端到底有没有给 `pnl` 字段 —— 调用方据此决定是否回退 */
  WALLET_PNL.hasData = !!pnl;

  /** 分币种浮动盈亏 */
  WALLET_PNL.floatByCcy = {};
  for (const [k, v] of Object.entries(pnl?.floatByCcy ?? {})) {
    WALLET_PNL.floatByCcy[String(k).toUpperCase()] = numOf(v);
  }

  /**
   * 分币种已实现盈亏 —— `realizedByCcy` 与 `byCcy` 内容相同，**取并集**。
   *
   * ⚠️ 取 `net`（已扣手续费）作为该币种的已实现盈亏。
   */
  WALLET_PNL.realizedByCcy = {};
  WALLET_PNL.grossByCcy = {};
  const realizedSrc = {
    ...(pnl?.realizedByCcy ?? {}),
    ...(pnl?.byCcy ?? {}),
  };
  for (const [k, v] of Object.entries(realizedSrc)) {
    const key = String(k).toUpperCase();
    if (!v) continue;
    WALLET_PNL.realizedByCcy[key] = numOf(v.net);
    WALLET_PNL.grossByCcy[key] = numOf(v.gross);
  }

  /**
   * ⚠️ **资金版本号** —— 通知订阅页面重算（钱包 / 持仓 / 汇率）。
   */
  bumpFundsVersion();
}

/**
 * ⭐ **2026-11-17** —— **归一化持仓的 `market` 字段**。
 *
 * ## 背景
 *
 * `part_user_position.market` 是 `varchar(5)` 自由文本（注释写 CN/HK/US，
 * 但库里可能有 `cn` 小写 / 空串 / 带空格 / `HKEX` 这类脏值）。
 *
 * 前端 `OpenScreen` 按 `market` 分组：
 * ```ts
 * const map = { CN: [], HK: [], US: [] };
 * holdings.forEach((h) => { map[h.mkt].push(h); });  // ← 不在 map 里 = undefined.push = 崩
 * ```
 * ⇒ **一个脏 market 值就能让整个资产页渲染中断（持仓分布空白）**。
 *
 * ## 归一规则
 * 1. `CN` / `HK` / `US`（忽略大小写与空白）⇒ 直接用
 * 2. 含 `hk` / `港` ⇒ `HK`；含 `us` / `美` ⇒ `US`；含 `cn` / `a股` / `sh` / `sz` ⇒ `CN`
 * 3. 按 `code` 形态推断：`sh/sz/bj` 前缀或 6 位数字 ⇒ `CN`；`hk` 前缀或 5 位数字 ⇒ `HK`；其余字母 ⇒ `US`
 * 4. 兜底 ⇒ `CN`（**绝不返回非法值**，保证前端不崩）
 */
export function normMarket(
  raw: string | undefined | null,
  code?: string,
): 'CN' | 'HK' | 'US' {
  const s = String(raw ?? '')
    .trim()
    .toUpperCase();
  if (s === 'CN' || s === 'HK' || s === 'US') return s;
  if (s.includes('HK') || s.includes('港')) return 'HK';
  if (s.includes('US') || s.includes('美')) return 'US';
  if (s.includes('CN') || s.includes('A') || s.includes('沪') || s.includes('深')) {
    return 'CN';
  }
  /** 按 code 形态推断 */
  const c = String(code ?? '')
    .trim()
    .toLowerCase();
  if (/^(sh|sz|bj)\d{6}$/.test(c)) return 'CN';
  if (/^\d{6}$/.test(c)) return 'CN';
  if (/^hk\d{4,5}$/.test(c) || /^\d{4,5}$/.test(c)) return 'HK';
  if (/^[a-z][a-z0-9.\-]{0,9}$/.test(c)) return 'US';
  return 'CN';
}

/**
 * ⭐ **2026-11-17** —— **数值归一**（防字符串 / null 导致的崩溃）。
 *
 * ## 背景
 *
 * 后端 `/fund/positions` 的数值字段（`qty` / `cost` / `marketValue` / `profit` …）
 * 有时是**字符串**（PHP DECIMAL 直接吐 `"100.00"`），有时是 `null`。
 *
 * 前端持仓行会执行 `h.qty.toLocaleString('en-US')` / `num(h.cost)` /
 * `(q?.p ?? h.cost).toFixed(2)` ⇒
 * **字符串或 null ⇒ `TypeError` ⇒ 整个资产页被 `ErrorBoundary` 拦截**
 * （用户看到的「页面加载失败 · 该页面的数据格式异常」）。
 *
 * ⇒ 这里统一转成**有限数字**，非法值一律归 `0`。
 */
function numOf(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

/**
 * ⭐ **v2.8** —— 写入 T+1 交收规则（`GET /fund/settle` 的 `rules`）。
 *
 * 实测：
 * ```json
 * { "CN": { "posDays": 1, "fundDays": 1 },
 *   "HK": { "posDays": 0, "fundDays": 2 },
 *   "US": { "posDays": 0, "fundDays": 1 } }
 * ```
 */
export function applySettleRules(
  rules: Record<string, { posDays: number; fundDays: number }>,
): void {
  for (const k of Object.keys(SETTLE_RULES)) delete SETTLE_RULES[k];
  for (const [k, v] of Object.entries(rules ?? {})) {
    if (!v) continue;
    SETTLE_RULES[k] = { posDays: v.posDays ?? 0, fundDays: v.fundDays ?? 0 };
  }
  bumpFundsVersion();
}

/**
 * 写入后端持仓。
 *
 * ⚠️ 后端持仓**没有成本价**字段（`cost` 为 0）⇒ 用「现价」兜底，
 *    避免盈亏算成 -100%。
 *
 * ⭐ **2026-11-17** —— **保留后端算好的现价 / 市值 / 盈亏 / 当日盈亏**。
 *
 * ## 背景（真实故障）
 *
 * 原实现只把 `code/name/market/qty/cost` 写进 `HOLDINGS`，
 * **把后端返回的 `currentPrice` / `marketValue` / `profit` / `dayProfit` 全丢了**
 * ⇒ 页面只能靠 `findQuote(code)` 从 `/market/quotes` 补现价。
 *
 * 而持仓标的**可能根本不在行情表里**：
 * - 新股上市前
 * - 配售转持仓（用户反馈过的场景）
 * - 停牌 / 行情源未覆盖
 *
 * ⇒ `findQuote()` 返回 `undefined` ⇒ 现价 0 ⇒ 市值 0 / 盈亏 0
 * ⇒ **用户看到「有持仓行，但数字全是 0」= 持仓不显示**。
 *
 * ⇒ 现在把后端给的数值**一起存下来**，前端按优先级取：
 *   ① 实时行情 → ② 后端 `currentPrice` → ③ 行情表 `findQuote()`
 */
export function applyRemotePositions(
  positions: {
    code: string;
    name: string;
    market: 'CN' | 'HK' | 'US';
    qty: number;
    cost: number;
    /** 现价（旧字段名） */
    price?: number;
    /** 现价（后端 v3.2 字段名） */
    currentPrice?: number;
    /** 是否拿到现价 */
    priced?: boolean;
    /** 后端算好的市值 / 盈亏 */
    marketValue?: number;
    profit?: number;
    profitPct?: number;
    dayProfit?: number;
    dayProfitPct?: number;
    /** ⭐⭐ 2026-11-18：后端 v3.2 当日盈亏字段名 */
    todayProfit?: number;
    todayProfitPct?: number;
    /** 昨收（部分后端版本给） */
    prevClose?: number;
    /** ⭐⭐ 2026-11-18：后端 v3.2 昨收字段名 */
    prevPrice?: number;
    /** ⭐ v2.8：T+1 锁定股数 */
    lockedQty?: number;
    /** ⭐ v2.8：解锁时间（毫秒时间戳） */
    unlockAt?: number | null;
    /** ⭐ v2.8：解锁日期（`YYYY-MM-DD`） */
    unlockDate?: string | null;
  }[],
  /**
   * ⭐⭐ **2026-11-18** —— 后端算好的**汇总**（`summary`）。
   *
   * 口径（用户实测确认）：
   * - `marketValue` = 持有总市值
   * - `profit` = 总盈亏
   * - `profitPct` = 总盈亏率（%）
   * - `lockedQty` = 总待解锁的持仓（股）
   * - `unpriced` = 没拿到现价的持仓数（不参与上面的合计）
   */
  summary?: {
    marketValue?: number;
    profit?: number;
    profitPct?: number;
    lockedQty?: number;
    unpriced?: number;
    /** ⭐⭐ 2026-11-18：总当日盈亏（后端权威值） */
    todayProfit?: number;
    todayProfitCNY?: number;
    /** ⭐⭐ 2026-11-18：分币种合计 */
    byCcy?: {
      currency: string;
      count: number;
      marketValue?: number;
      profit?: number;
      profitPct?: number;
      todayProfit?: number;
      todayProfitCNY?: number;
    }[];
  } | null,
): void {
  /**
   * ⚠️ **后端返回空数组 ⇒ 清空本地持仓**（2026-11-12）。
   *
   * 之前 `if (!positions.length) return;` ⇒ 用户实际**没有任何持仓**时，
   * 页面上仍显示原型演示的 6 只假持仓。
   * ⇒ 现在以**后端为准**：空就是空。
   */
  HOLDINGS.length = 0;
  /** ⭐ v2.8：T+1 锁定信息也要重置 */
  for (const k of Object.keys(HOLDING_LOCKS)) delete HOLDING_LOCKS[k];
  /**
   * ⭐⭐ **2026-11-18** —— 写入后端汇总（`summary`）。
   *
   * ⚠️ 后端没给 `summary` ⇒ 归零（不保留上一次的旧值，避免串号）。
   */
  HOLDING_SUMMARY.marketValue = numOf(summary?.marketValue);
  HOLDING_SUMMARY.profit = numOf(summary?.profit);
  HOLDING_SUMMARY.profitPct = numOf(summary?.profitPct);
  HOLDING_SUMMARY.lockedQty = numOf(summary?.lockedQty);
  HOLDING_SUMMARY.unpriced = numOf(summary?.unpriced);
  /**
   * ⭐⭐ **2026-11-18** —— **总当日盈亏**（后端权威值）。
   *
   * 后端实测 `summary.todayProfit` = -760（前端自算会是 -724.46，口径不同）。
   */
  HOLDING_SUMMARY.todayProfit = numOf(summary?.todayProfit);
  /** ⭐⭐ **2026-11-18** —— **分币种合计**（`byCcy`） */
  HOLDING_SUMMARY.byCcy = (summary?.byCcy ?? []).map((b) => ({ ...b }));
  for (const p of positions) {
    /**
     * ⚠️⚠️ **2026-11-17** —— **`market` 必须归一化**（否则整页崩）。
     *
     * ## 背景
     *
     * `part_user_position.market` 是 `varchar(5)` 自由文本（注释写 CN/HK/US，
     * 但历史数据里可能有 `cn` 小写 / 空串 / `HK ` 带空格 / `HKEX` 之类）。
     *
     * 前端 `OpenScreen` 里：
     * ```ts
     * const map = { CN: [], HK: [], US: [] };
     * holdings.forEach((h) => { map[h.mkt].push(h); });   // ← mkt 不在 map 里 = undefined.push
     * ```
     * ⇒ **`map[h.mkt]` 是 `undefined` ⇒ `.push` 抛 TypeError**
     * ⇒ **整个资产页渲染中断 ⇒ 持仓分布 Tab 空白**（后端明明有数据）。
     *
     * ⇒ 现在这里**强制归一**：拿不到合法市场 ⇒ 按 `code` 形态推断，
     *    再不行 ⇒ 归到 `CN`（保证不崩；数值由后端兜底）。
     */
    const market = normMarket(p.market, p.code);
    /** ⚠️ 现价优先取后端 v3.2 的 `currentPrice`，其次旧字段 `price` */
    const backendPrice =
      numOf(p.currentPrice) > 0
        ? numOf(p.currentPrice)
        : numOf(p.price) > 0
          ? numOf(p.price)
          : undefined;
    const cost = numOf(p.cost) || backendPrice || 0;
    HOLDINGS.push({
      code: p.code,
      name: p.name,
      market,
      qty: numOf(p.qty),
      cost,
      /** ⭐ 后端现价（行情表查不到时的兜底） */
      price: backendPrice,
      marketValue: numOf(p.marketValue),
      /**
       * ⭐⭐ **2026-11-18** —— 盈亏字段**保留 `undefined`**（不能用 `numOf` 归 0）。
       *
       * ## 为什么
       *
       * `numOf(undefined)` = `0` ⇒ 「后端没给 `profit`」与「后端给 `profit: 0`」
       * 变得无法区分 ⇒ 前端没法判断「该用后端值还是自己算」。
       *
       * ⇒ 这里：字段**缺失** ⇒ `undefined`（前端自算）；
       *    字段**存在**（哪怕是 0）⇒ 原值（用后端的）。
       */
      profit: p.profit === undefined || p.profit === null ? undefined : numOf(p.profit),
      profitPct: p.profitPct === undefined || p.profitPct === null ? undefined : numOf(p.profitPct),
      /**
       * ⭐⭐ **2026-11-18** —— **当日盈亏读后端 `todayProfit`**（旧版叫 `dayProfit`）。
       *
       * 后端 v3.2 实测：`{ "todayProfit": -760, "todayProfitPct": -4.68 }`
       * ⚠️ 之前只读 `dayProfit` ⇒ 永远是 `undefined` ⇒ 前端自算（口径不一致）。
       */
      dayProfit:
        p.todayProfit !== undefined && p.todayProfit !== null
          ? numOf(p.todayProfit)
          : p.dayProfit === undefined || p.dayProfit === null
            ? undefined
            : numOf(p.dayProfit),
      dayProfitPct:
        p.todayProfitPct !== undefined && p.todayProfitPct !== null
          ? numOf(p.todayProfitPct)
          : p.dayProfitPct === undefined || p.dayProfitPct === null
            ? undefined
            : numOf(p.dayProfitPct),
      /** ⚠️ 后端 v3.2 是 `prevPrice`（旧版 `prevClose`） */
      prev:
        p.prevPrice !== undefined && p.prevPrice !== null
          ? numOf(p.prevPrice)
          : p.prevClose === undefined || p.prevClose === null
            ? undefined
            : numOf(p.prevClose),
    });
    /** ⭐ v2.8：记录 T+1 锁定信息（有才记） */
    if (numOf(p.lockedQty) > 0) {
      HOLDING_LOCKS[p.code] = {
        lockedQty: numOf(p.lockedQty),
        unlockAt: p.unlockAt ?? null,
        unlockDate: p.unlockDate ?? null,
      };
    }
  }
  bumpFundsVersion();
}

/**
 * 写入后端汇率。
 *
 * ⚠️ 后端 `base=CNY`，`rates` 是 `CNY→X`（`rate` = 1 单位 CNY 可兑换的 X 数量）；
 *    前端 `FXR` 的口径是 **1 单位 X = ? 单位 CNY**（`FXR.HKD = 0.9259` 表示 1 HKD ≈ 0.9259 CNY）
 *    —— 两者方向**相反**，需取倒数。
 *
 * ⚠️ **2026-11-12 修复（P0）** —— 原实现写的是
 *    `if (FXR.HKD) FXR.CNY = FXR.HKD;`
 *    ⇒ `FXR.CNY` 被赋成 `0.925926`（HKD 的值），
 *    而本表是 **CNY 基准** ⇒ `FXR.CNY` 必须恒为 `1`。
 *
 *    错误后果（实测后端 rate：CNY→HKD 1.08 / CNY→USD 0.1285）：
 *      fxRate('CNY','HKD') = 0.9259/0.9259 = **1.0**   （应为 1.08，偏差 −7.4%）
 *      fxRate('CNY','USD') = 0.9259/7.7821 = **0.11898**（应为 0.1285，偏差 −7.4%）
 *      walletTotal('CNY') 把 HKD 也乘 `FXR.CNY` ⇒ **HKD 持仓被高估 ~8%**。
 *
 * ⇒ 现在：`FXR.CNY` 恒为 `1`，其余币种按后端 rate 取倒数写入。
 */
export function applyRemoteRates(
  rates: { from: string; to: string; rate: number }[],
): void {
  let applied = false;
  for (const r of rates) {
    if (r.from !== 'CNY' || !r.rate) continue;
    // 1 X = (1 / r.rate) CNY
    const v = 1 / r.rate;
    if (r.to === 'HKD') FXR.HKD = v;
    else if (r.to === 'USD') FXR.USD = v;
    else if (r.to === 'USDT') FXR.USDT = v;
    applied = true;
  }
  /** ⚠️ 本表是 **CNY 基准** ⇒ CNY 自身恒为 1（绝不能写成 `FXR.HKD`） */
  FXR.CNY = 1;
  /**
   * ⭐⭐ **2026-11-18** —— 标记汇率**已来自后端**。
   *
   * ⚠️ 只有真正拿到后端汇率才置 `true`
   *    ⇒ 前端不会拿占位汇率当真实汇率去算资产 / 兑换比例。
   */
  if (applied) FX_STATUS.fromRemote = true;
  bumpFundsVersion();
}

/* ------------------------------------------------------------------ *
 * 远程行情轮询
 * ------------------------------------------------------------------ */

/** 轮询间隔（毫秒） */
export const QUOTE_POLL_MS = 8000;

/** 是否允许轮询 */
let polling = false;
let pollTimer: ReturnType<typeof setInterval> | null = null;

/**
 * 启动行情轮询。
 *
 * ⚠️ 只轮询**当前可见市场**，避免无谓请求。
 */
export function startQuotePolling(
  fetchFn: (mkt: 'CN' | 'HK' | 'US') => Promise<Quote[]>,
  getMarket: () => 'CN' | 'HK' | 'US',
): void {
  if (polling) return;
  polling = true;
  pollTimer = setInterval(async () => {
    try {
      const list = await fetchFn(getMarket());
      applyRemoteQuotes(list);
    } catch {
      /* 静默失败：保留上次数据 */
    }
  }, QUOTE_POLL_MS);
}

/** 停止行情轮询 */
export function stopQuotePolling(): void {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = null;
  polling = false;
}

/**
 * ⚠️ **2026-11-17** —— 退出登录时清空持仓 / 钱包内存。
 *
 * `HOLDINGS` / `WALLET*` 是模块级内存（不在 zustand 里），`logout` 只清了
 * store ⇒ A 退出、B 登录后内存里还是 A 的持仓，直到下次拉成功才覆盖。
 * ⇒ 退出时调一次，回到「空就是空」的诚实状态。
 */
export function clearRemoteFunds(): void {
  HOLDINGS.length = 0;
  for (const k of Object.keys(HOLDING_LOCKS)) delete HOLDING_LOCKS[k];
  /** ⭐⭐ 2026-11-18：后端汇总也要清（否则 A 用户的合计留给 B 看） */
  HOLDING_SUMMARY.marketValue = 0;
  HOLDING_SUMMARY.profit = 0;
  HOLDING_SUMMARY.profitPct = 0;
  HOLDING_SUMMARY.lockedQty = 0;
  HOLDING_SUMMARY.unpriced = 0;
  HOLDING_SUMMARY.todayProfit = 0;
  HOLDING_SUMMARY.byCcy = [];
  WALLET.CNY = 0;
  WALLET.HKD = 0;
  WALLET.USD = 0;
  WALLET_USDT.v = 0;
  WALLET_FROZEN.CNY = 0;
  WALLET_FROZEN.HKD = 0;
  WALLET_FROZEN.USD = 0;
  WALLET_PENDING_SETTLE.CNY = 0;
  WALLET_PENDING_SETTLE.HKD = 0;
  WALLET_PENDING_SETTLE.USD = 0;
  WALLET_SETTLE_AT.CNY = 0;
  WALLET_SETTLE_AT.HKD = 0;
  WALLET_SETTLE_AT.USD = 0;
  bumpFundsVersion();
}
