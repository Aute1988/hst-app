/**
 * 资金流向 / 大宗交易 / 盘前盘后 / 两融 / 战略配售 —— **类型定义与空占位**
 *
 * ⚠️ **2026-11-18 上线前清理** —— 数值全部来自后端接口，
 *    本文件只保留**类型**与**空数组占位**（供引用兼容）。
 */
import type { MarketKey } from '../types/market';

/* ------------------------------------------------------------------ *
 * 大盘资金流向
 * ------------------------------------------------------------------ */

export interface FundFlowSnapshot {
  /** 大盘名称（A股 / 港股 / 美股） */
  name: string;
  /** 金额单位（亿元 / 亿港元 / 亿美元） */
  cur: string;
  /** 大盘主力净流入（亿元） */
  net: number;
  /** 主力流入 */
  inflow: number;
  /** 主力流出 */
  outflow: number;
  /** 额外指标 1（A股=北向资金 / 港股=南向资金 / 美股=ETF资金净流入） */
  northbound: number;
  /** 额外指标 2（A股=融资余额变动 / 港股=卖空成交额 / 美股=期权看涨/看跌比） */
  marginChange: number;
  /** 资金分布：超大单 / 大单 / 中单 / 小单 */
  distribution: { label: string; value: number }[];
  /** 行业板块主力净流入 */
  sectors: { name: string; value: number }[];
}

export const FUND_FLOW: Record<MarketKey, FundFlowSnapshot> = {
  CN: {
    name: 'A股',
    cur: '亿元',
    net: -35.88,
    inflow: 1136.51,
    outflow: 1172.4,
    northbound: 53.94,
    marginChange: 22.82,
    distribution: [
      { label: '超大单', value: -32.61 },
      { label: '大单', value: 31.42 },
      { label: '中单', value: -14.91 },
      { label: '小单', value: 20.81 },
    ],
    sectors: [
      { name: '半导体', value: 44.34 },
      { name: '软件开发', value: 42.63 },
      { name: '汽车整车', value: 21.1 },
      { name: '银行', value: -1.14 },
      { name: '白酒', value: -2.35 },
      { name: '医药', value: -3.36 },
      { name: '有色金属', value: -39.32 },
      { name: '电力设备', value: -40.61 },
    ],
  },
  HK: {
    name: '港股',
    cur: '亿港元',
    net: 18.42,
    inflow: 486.27,
    outflow: 467.85,
    northbound: 36.52,
    marginChange: 12.74,
    distribution: [
      { label: '超大单', value: 22.14 },
      { label: '大单', value: 9.73 },
      { label: '中单', value: -6.28 },
      { label: '小单', value: -7.17 },
    ],
    sectors: [
      { name: '资讯科技', value: 28.6 },
      { name: '可选消费', value: 18.2 },
      { name: '金融', value: 9.4 },
      { name: '医疗保健', value: -3.2 },
      { name: '地产建筑', value: -8.7 },
      { name: '原材料', value: -11.3 },
      { name: '能源', value: -14.8 },
      { name: '电讯', value: -19.1 },
    ],
  },
  US: {
    name: '美股',
    cur: '亿美元',
    net: 52.31,
    inflow: 1420.66,
    outflow: 1368.35,
    northbound: 21.44,
    marginChange: 1.18,
    distribution: [
      { label: '超大单', value: 41.05 },
      { label: '大单', value: 25.88 },
      { label: '中单', value: -8.44 },
      { label: '小单', value: -6.18 },
    ],
    sectors: [
      { name: '信息技术', value: 52.4 },
      { name: '通讯服务', value: 31.2 },
      { name: '可选消费', value: 14.8 },
      { name: '金融', value: -9.3 },
      { name: '医疗保健', value: -14.6 },
      { name: '工业', value: -18.2 },
      { name: '能源', value: -22.7 },
      { name: '公用事业', value: -27.9 },
    ],
  },
};

/** 大盘指数主力净流入（亿元） */
export const INDEX_FLOW: Record<MarketKey, { code: string; main: number }[]> = {
  CN: [
    { code: 'SH', main: 80.02 },
    { code: 'SZ', main: 84.05 },
    { code: 'CYB', main: -38.48 },
  ],
  HK: [
    { code: 'HSI', main: 42.16 },
    { code: 'HSTECH', main: 28.73 },
    { code: 'HSCEI', main: -12.44 },
  ],
  US: [
    { code: 'DJI', main: 18.62 },
    { code: 'IXIC', main: 46.35 },
    { code: 'SPX', main: 24.18 },
  ],
};

/** 个股主力净流入（亿元） */
export const STOCK_FLOW: Record<MarketKey, { code: string; main: number }[]> = {
  CN: [
    { code: '300750', main: 1.44 },
    { code: '601318', main: -4.55 },
    { code: '600519', main: -5.66 },
    { code: '600036', main: 3.21 },
    { code: '601899', main: 2.87 },
    { code: '600900', main: 1.63 },
    { code: '601012', main: -1.85 },
    { code: '000858', main: -2.42 },
    { code: '002594', main: 4.76 },
    { code: '600276', main: 2.09 },
  ],
  HK: [
    { code: '00700', main: 2.86 },
    { code: '09988', main: -1.22 },
    { code: '03690', main: 0.74 },
    { code: '01810', main: 1.95 },
    { code: '09992', main: 3.18 },
    { code: '00388', main: 0.42 },
    { code: '00939', main: 0.86 },
    { code: '02318', main: 0.57 },
    { code: '00857', main: -0.64 },
    { code: '01299', main: 1.13 },
  ],
  US: [
    { code: 'NVDA', main: 8.42 },
    { code: 'AAPL', main: -3.15 },
    { code: 'TSLA', main: 5.08 },
    { code: 'MSFT', main: 2.34 },
    { code: 'GOOGL', main: 1.87 },
    { code: 'AMZN', main: 4.21 },
    { code: 'META', main: 6.53 },
    { code: 'AVGO', main: -2.18 },
    { code: 'NFLX', main: 3.76 },
    { code: 'AMD', main: 2.95 },
  ],
};

/* ------------------------------------------------------------------ *
 * 大宗交易
 * ------------------------------------------------------------------ */

export interface BlockTradeItem {
  code: string;
  /** 买方营业部 */
  buyer: string;
  /** 成交价 */
  price: number;
  /** 溢价率（%） */
  premium: number;
  /** 成交额（亿） */
  amount: number;
}

export const BLOCK_TRADES: BlockTradeItem[] = [];

/* ------------------------------------------------------------------ *
 * 盘前盘后榜（美股）
 * ------------------------------------------------------------------ */

export interface PrePostItem {
  code: string;
  /** 盘前价 */
  prePrice: number;
  /** 盘前涨跌幅 */
  prePct: number;
  /** 收盘价 */
  closePrice: number;
}

export const PRE_MARKET: PrePostItem[] = [];

export const POST_MARKET: PrePostItem[] = [];

/* ------------------------------------------------------------------ *
 * 融资融券（仅 A股）
 * ------------------------------------------------------------------ */

export interface MarginTarget {
  code: string;
  /** 融资比例（%） */
  ratio: number;
}

export const MARGIN_TARGETS: MarginTarget[] = [];

/** 融券池（后端数据源，`GET /margin/short-pool`） */
export const SHORT_POOL: { code: string; lendQty: number; fee: number }[] = [];

/**
 * ⭐⭐ **2026-11-18** —— **已删除静态两融规则 `MARGIN_RULES`**。
 *
 * ## 为什么删
 *
 * 两融规则只来自后端 `GET /config/margin-rules`
 * （实测返回 6 条真实规则，与这份写死的内容逐字相同）。
 *
 * 这份写死的清单是**死代码**（`MarginScreen` 早就改用后端），
 * 但它有**真实危害**：
 * - 后端调整规则（改维持担保比例、改适用范围）⇒ 前端这份**不会更新**
 *   ⇒ 页面显示的规则与后台实际执行**不一致**
 *   ⇒ 涉及**杠杆风险告知**，属于合规问题。
 *
 * ⇒ 删除。页面直接用后端返回（`MarginScreen` 的 `useRemoteMarginRules()`）。
 */

/* ------------------------------------------------------------------ *
 * 战略配售
 * ------------------------------------------------------------------ */

export interface PlacementItem {
  code: string;
  name: string;
  market: 'CN' | 'HK';
  /** 发行价格 */
  price: number;
  /** 中签率（%） */
  winRate: number;
  /** 发行总数 */
  total: string;
  /** 已申购进度（%） */
  progress: number;
  deadline: string;
  /** 是否已申购 */
  subscribed: boolean;
}

export const PLACEMENTS: PlacementItem[] = [];
