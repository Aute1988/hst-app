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
  /** 市盈率 */
  pe?: number;
  /** 换手率 */
  turnover?: number;
  /** 均价 */
  avg?: number;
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
