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
import { WALLET, HOLDINGS, FXR, bumpFundsVersion } from '../data/funds';
import {
  registerBackendQuote,
  hasBackendCodes,
  getBackendCodes,
  getBackendStockCodes,
  getBackendIndexCodes,
} from '../data/backendUniverse';
import { setLivePrices, markRemotePricesReady } from '../hooks/useLiveQuotes';
import type { Quote } from '../types/market';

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
  for (const q of list) {
    if (!q?.code) continue;
    /**
     * ⚠️ 登记到后端标的清单（含指数判定）。
     *
     * 后端 `/market/quotes` **不返回 `idx` 标记**
     * ⇒ `api/market.ts` 的 `toQuote()` 已按**已知指数代码全集**打上 `idx: true`，
     *    这里直接用 `q.idx` 即可。
     */
    registerBackendQuote(q, !!q.idx);
    const base = ALL_QUOTES[q.code];
    if (!base) {
      // 新标的（后端有、静态表没有）⇒ 直接写入
      QUOTES[q.code] = q;
      ALL_QUOTES[q.code] = q;
      overridden.add(q.code);
      if (Number.isFinite(q.p)) priceMap[q.code] = q.p;
      n++;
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
      p: q.p,
      prev: q.prev,
      d: q.d ?? base.d,
      idx: q.idx ?? base.idx,
      live: q.live ?? base.live,
    };
    for (const [k, v] of Object.entries(q)) {
      if (v === undefined || v === null || v === '') continue;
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
    QUOTES[q.code] = merged;
    ALL_QUOTES[q.code] = merged;
    overridden.add(q.code);
    if (Number.isFinite(merged.p)) priceMap[q.code] = merged.p;
    n++;
  }
  // 同步到实时价格表（让页面立刻显示后端真实价）
  if (Object.keys(priceMap).length) {
    setLivePrices(priceMap);
    markRemotePricesReady();
  }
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
 * ⚠️ 后端 `wallets[].currency` 含 `USDT`，而原型 `WALLET` 只有 3 个币种
 *    （`USDT` 复用 USD 钱包，见 `WALLET_CUR`）⇒ **USDT 余额不写入**。
 */
export function applyRemoteWallet(wallets: {
  currency: string;
  total: number;
  available: number;
  frozen: number;
}[]): void {
  for (const w of wallets) {
    const cur = w.currency as keyof typeof WALLET;
    if (!(cur in WALLET)) continue;
    // 用「总额」覆盖（原型 `WAL()` 存的就是总额）
    WALLET[cur] = w.total;
  }
  /**
   * ⚠️ **资金版本号** —— 通知订阅页面重算（钱包 / 持仓 / 汇率）。
   */
  bumpFundsVersion();
}

/**
 * 写入后端持仓。
 *
 * ⚠️ 后端持仓**没有成本价**字段（`cost` 为 0）⇒ 用「现价」兜底，
 *    避免盈亏算成 -100%。
 */
export function applyRemotePositions(
  positions: {
    code: string;
    name: string;
    market: 'CN' | 'HK' | 'US';
    qty: number;
    cost: number;
    price: number;
  }[],
): void {
  /**
   * ⚠️ **后端返回空数组 ⇒ 清空本地持仓**（2026-11-12）。
   *
   * 之前 `if (!positions.length) return;` ⇒ 用户实际**没有任何持仓**时，
   * 页面上仍显示原型演示的 6 只假持仓。
   * ⇒ 现在以**后端为准**：空就是空。
   */
  HOLDINGS.length = 0;
  for (const p of positions) {
    const cost = p.cost || p.price || 0;
    HOLDINGS.push({
      code: p.code,
      name: p.name,
      market: p.market,
      qty: p.qty,
      cost,
    });
  }
  bumpFundsVersion();
}

/**
 * 写入后端汇率。
 *
 * ⚠️ 后端 `base=CNY`，`rates` 是 `CNY→X`；
 *    原型 `FXR` 是 `X→CNY`（`FXR.HKD=1` 表示 1 HKD = 1 CNY）——
 *    两者方向**相反**，需取倒数。
 */
export function applyRemoteRates(
  rates: { from: string; to: string; rate: number }[],
): void {
  for (const r of rates) {
    if (r.from !== 'CNY' || !r.rate) continue;
    // 1 X = (1 / r.rate) CNY
    const v = 1 / r.rate;
    if (r.to === 'HKD') FXR.HKD = v;
    else if (r.to === 'USD') FXR.USD = v;
    else if (r.to === 'USDT') FXR.USDT = v;
  }
  // 原型 `FXR.CNY = 1.08`（1 CNY = 1.08 HKD）⇒ 保持 CNY↔HKD 的原型关系
  if (FXR.HKD) FXR.CNY = FXR.HKD;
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
