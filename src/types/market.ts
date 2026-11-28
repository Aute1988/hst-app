/** 市场与行情相关类型定义 */

export type MarketKey = 'CN' | 'HK' | 'US';

export type MarketLabel = 'A股' | '港股' | '美股';

export interface Quote {
  /** 代码，如 601318 / 00700 / AAPL */
  code: string;
  /** 名称 */
  name: string;
  /** 所属市场 */
  mkt: MarketKey;
  /** 交易所代码（SH / SZ / HK / US），展示于行情标签 */
  exch?: string;
  /** 最新价 */
  p: number;
  /** 昨收 */
  prev: number;
  /** 小数位 */
  d: number;
  /** 是否指数 */
  idx?: boolean;
  /** 是否实时交易中（美股休市） */
  live?: boolean;
  /** 波动率（演示用） */
  vol?: number;
  /** 今开 */
  open?: number;
  /** 最高 */
  high?: number;
  /** 最低 */
  low?: number;
  /** 成交量 */
  volume?: number;
  /** 成交额 */
  amount?: number;
  /** 市值 */
  marketCap?: number;
  /** 市值展示文本（如 4521亿） */
  mktCap?: string;
  /**
   * ⭐⭐ **2026-11-28 自建腾讯源** —— 流通市值（元）。
   */
  floatMarketCap?: number;
  /**
   * ⭐⭐ **2026-11-28 自建腾讯源** —— 总股本 / 流通股本（股）。
   *
   * 实测 `sh600519`：`totalShares = 1250081601`
   * ⇒ **市值 = totalShares × 现价**（与腾讯字段交叉验证一致）。
   */
  totalShares?: number;
  floatShares?: number;
  /** 市盈率 */
  pe?: number;
  /** 换手率 */
  turnover?: number;
  /** 均价 */
  avg?: number;
  /**
   * ⭐⭐ **2026-11-28** —— **数据时刻**（Unix **秒**）。
   *
   * 后端 `/market/quotes` 每条都带 `t`（数据源产生这条快照的时刻）。
   *
   * ⇒ **休市日用它算「数据截止日」**（见 `src/utils/marketHoliday.ts`）：
   *    休市时行情是最后一个交易日的收盘快照 ⇒ 用户需要知道数据停在哪天。
   */
  t?: number;
  /**
   * ⭐ **2026-11-14 后端新增** —— 主动买入 / 主动卖出 / 主动净额。
   *
   * 实测（美股 AAPL）：`activeBuy: 15015044, activeSell: 25012423, activeNet: -9997379`
   *
   * ⭐⭐ **2026-11-28 自建腾讯源** —— A 股用腾讯**外盘 / 内盘**填充
   *   （外盘 = 主动买入，内盘 = 主动卖出，单位「股」）。
   */
  activeBuy?: number;
  activeSell?: number;
  activeNet?: number;
  /**
   * ⚠️ **后端 `change`**（2026-11-14 全接口实测复核）
   *
   * ## 实测口径：**CN/HK = 涨跌幅 %；US 不可用**
   *
   * 取证（`/market/indices` 同条目另有 `change_price` 涨跌额）：
   * ```
   * IXIC  change = -0.91   change_price = -229.82
   *        -229.82 / 25136.27 * 100 = -0.9143%   ← change 是 %
   * ```
   * A股按 % 反推昨收 **16/16** 落在 `[low, high]` 区间内；
   * 美股 `change` 与真实值**完全对不上**（`gb_nvda -4.86` vs 真 `+0.082%`）。
   *
   * ⚠️ **为什么必须有这个字段**：
   *   后端 `prev`（昨收）字段**坏了** —— CN/HK 100% `p == prev`，
   *   ⇒ 前端若用 `p - prev` 自算涨跌，A股/港股会**恒为 0**（显示灰色）。
   *
   * ⇒ ⚠️ **绝不要直接用此字段当涨跌额**（旧代码踩过坑）。
   *   统一走 `src/utils/format.ts` 的 `calcChange()`（内部按市场分流）。
   */
  change?: number;
  /** 所属行业板块 */
  sector?: string;
  /** 指数成分权重（%） */
  weight?: number;
}

export interface IndexDef {
  code: string;
  name: string;
  mkt: MarketKey;
}

/** 币种 */
export type Currency = 'CNY' | 'HKD' | 'USD';

/** 市场与币种映射 */
export const MK_CUR: Record<MarketKey, Currency> = {
  CN: 'CNY',
  HK: 'HKD',
  US: 'USD',
};

/**
 * 市场名称 —— 用户需求 6：
 * 港股卡片叫「港股」（不是「香港」），美股卡片叫「美股」（不是「美国」）。
 */
export const MK_NAME: Record<MarketKey, string> = {
  CN: 'A股',
  HK: '港股',
  US: '美股',
};

export const CUR_NAME: Record<Currency, string> = {
  CNY: '人民币',
  HKD: '港元',
  USD: '美元',
};
