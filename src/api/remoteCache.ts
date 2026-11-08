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
 * ## 静态数据兜底
 *
 * 后端未覆盖到的代码**保留静态值**（`QUOTES` 里原本就有），
 * ⇒ 后端数据不全时页面依然可看，不会白屏。
 */
import { QUOTES, ALL_QUOTES } from '../data/quotes';
import { WALLET, HOLDINGS, FXR } from '../data/funds';
import type { Quote } from '../types/market';

/* ------------------------------------------------------------------ *
 * 远程行情覆盖
 * ------------------------------------------------------------------ */

/** 已被远程数据覆盖的代码集合 */
const overridden = new Set<string>();

/**
 * 把后端行情写入静态表。
 *
 * ⚠️ **只覆盖「后端确实返回了值」的字段** —— 后端未提供的字段
 * （如 `sector` / `weight`）保留静态值，避免把静态数据清空。
 */
export function applyRemoteQuotes(list: Quote[]): number {
  let n = 0;
  for (const q of list) {
    if (!q?.code) continue;
    const base = ALL_QUOTES[q.code];
    if (!base) {
      // 新标的（后端有、静态表没有）⇒ 直接写入
      QUOTES[q.code] = q;
      ALL_QUOTES[q.code] = q;
      overridden.add(q.code);
      n++;
      continue;
    }
    // 合并：后端有值优先，静态兜底
    const merged: Quote = { ...base };
    for (const [k, v] of Object.entries(q)) {
      if (v === undefined || v === null || v === '') continue;
      if (typeof v === 'number' && v === 0 && base[k as keyof Quote] !== 0) {
        // 后端返回 0 但静态有值 ⇒ 保留静态（如 volume/amount 的 0 占位）
        continue;
      }
      (merged as unknown as Record<string, unknown>)[k] = v;
    }
    QUOTES[q.code] = merged;
    ALL_QUOTES[q.code] = merged;
    overridden.add(q.code);
    n++;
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
  if (!positions.length) return;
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
