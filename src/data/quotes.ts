/**
 * 行情表 —— **唯一数据源是后端接口**。
 *
 * ⚠️ **2026-11-12：mock / 静态演示数据已彻底删除。**
 *
 * 之前这里有一张写死的 `QUOTES` 字典（茅台 1458.37 / 腾讯 612.19 / 英伟达 186.26 …），
 * 以及 `SECTOR_QUOTES` / `INDEX_CONSTITUENTS` 等派生假数据。
 * ⇒ 后端没覆盖到的标的会显示**假价**，联调时无法分辨数据真伪。
 *
 * ## 现在的机制
 *
 * 后端 `GET /market/quotes` 拉回来后，由 `src/api/remoteCache.ts`
 * 调用 `applyRemoteQuotes()` **原地写入**本表 ⇒ 页面里原有的
 * `QUOTES[code]` / `findQuote(code)` **零改动**即拿到真实数据。
 *
 * ⇒ **后端还没回来 / 后端没有的标的 ⇒ 本表里没有它 ⇒ 页面显示空状态（--）**。
 */
import type { Quote } from '../types/market';

/**
 * 行情表（运行时由后端数据填充）。
 *
 * ⚠️ **初始为空** —— 联调阶段不许有任何静态兜底价。
 */
export const QUOTES: Record<string, Quote> = {};

/** 合并视图（与 `QUOTES` 同源，保留别名以便历史引用不用改） */
export const ALL_QUOTES: Record<string, Quote> = QUOTES;

/**
 * 查找个股行情。
 *
 * ⚠️ **查不到就返回 `undefined`** —— 调用方必须自己处理「无行情」，
 *    不允许用静态假价兜底。
 */
export function findQuote(code: string): Quote | undefined {
  if (!code) return undefined;
  return QUOTES[code];
}

/**
 * 交易规则（**纯配置，不是行情数据**）。
 *
 * ⚠️ 用户需求 5：
 *   - **A 股**：保留「市价单 / 限价单」两个按钮，但**限价单也按市价成交**
 *     （提交时用实时价，不是用户输入的限价）。
 *   - **港股 / 美股**：**去掉「限价单」按钮**，只保留市价交易。
 *
 * ⇒ 只有 A 股 `limit: true`，港股 / 美股 `limit: false`。
 */
export interface MarketRule {
  limit: boolean;
  market: boolean;
  ipo: boolean;
  margin: boolean;
}

export const MARKET_RULES: Record<'CN' | 'HK' | 'US', MarketRule> = {
  CN: { limit: true, market: true, ipo: true, margin: true },
  HK: { limit: false, market: true, ipo: true, margin: false },
  US: { limit: false, market: true, ipo: false, margin: false },
};
