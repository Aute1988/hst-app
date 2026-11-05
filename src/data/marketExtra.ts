/**
 * 资金流向 / 大宗交易 / 盘前盘后 / 两融 / 战略配售 演示数据
 */
import type { MarketKey } from '../types/market';
import { withMock } from '../utils/mock';
import {
  MOCK_BLOCK_TRADES,
  MOCK_POST_MARKET,
  MOCK_PRE_MARKET,
  MOCK_MARGIN_TARGETS,
  MOCK_SHORT_POOL,
  MOCK_PLACEMENTS,
} from './mockData';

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

export const BLOCK_TRADES: BlockTradeItem[] = withMock(MOCK_BLOCK_TRADES, [
  { code: '300750', buyer: '中信证券总部', price: 349.72, premium: -10.01, amount: 6.48 },
  { code: '600519', buyer: '华泰证券上海', price: 1412.79, premium: -3.13, amount: 5.28 },
  { code: '601318', buyer: '中信证券总部', price: 60.57, premium: 4.89, amount: 0.57 },
  { code: '00700', buyer: '华泰证券上海', price: 608.19, premium: -0.65, amount: 1.33 },
  { code: '09988', buyer: '机构专用', price: 161.33, premium: -4.22, amount: 6.86 },
  { code: '03690', buyer: '机构专用', price: 107.11, premium: 4.11, amount: 7.18 },
  { code: '01810', buyer: '国泰君安深圳', price: 53.94, premium: 3.08, amount: 2.27 },
  { code: '09992', buyer: '机构专用', price: 258.83, premium: 4.0, amount: 3.28 },
  { code: '00388', buyer: '机构专用', price: 395.62, premium: -7.28, amount: 2.02 },
  { code: 'AAPL', buyer: '机构专用', price: 259.67, premium: -1.2, amount: 3.16 },
  { code: 'NVDA', buyer: '中信证券总部', price: 195.47, premium: 4.94, amount: 1.32 },
  { code: 'TSLA', buyer: '中信证券总部', price: 422.11, premium: -5.99, amount: 9.1 },
  { code: 'MSFT', buyer: '国泰君安深圳', price: 520.4, premium: -0.03, amount: 8.5 },
  { code: 'GOOGL', buyer: '机构专用', price: 274.06, premium: 5.44, amount: 8.74 },
]);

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

export const PRE_MARKET: PrePostItem[] = withMock(MOCK_PRE_MARKET, [
  { code: 'AAPL', prePrice: 265.9, prePct: 1.17, closePrice: 262.82 },
  { code: 'TSLA', prePrice: 451.66, prePct: 0.6, closePrice: 448.98 },
  { code: 'NVDA', prePrice: 186.94, prePct: 0.36, closePrice: 186.26 },
  { code: 'MSFT', prePrice: 521.36, prePct: 0.16, closePrice: 520.54 },
  { code: 'GOOGL', prePrice: 253.6, prePct: -2.43, closePrice: 259.92 },
]);

export const POST_MARKET: PrePostItem[] = withMock(MOCK_POST_MARKET, [
  { code: 'AAPL', prePrice: 263.44, prePct: 0.24, closePrice: 262.82 },
  { code: 'TSLA', prePrice: 444.2, prePct: -1.07, closePrice: 448.98 },
  { code: 'NVDA', prePrice: 187.65, prePct: 0.75, closePrice: 186.26 },
  { code: 'MSFT', prePrice: 519.88, prePct: -0.13, closePrice: 520.54 },
  { code: 'GOOGL', prePrice: 261.04, prePct: 0.43, closePrice: 259.92 },
]);

/* ------------------------------------------------------------------ *
 * 融资融券（仅 A股）
 * ------------------------------------------------------------------ */

export interface MarginTarget {
  code: string;
  /** 融资比例（%） */
  ratio: number;
}

export const MARGIN_TARGETS: MarginTarget[] = withMock(MOCK_MARGIN_TARGETS, [
  { code: '300750', ratio: 60 },
  { code: '600519', ratio: 60 },
  { code: '601318', ratio: 30 },
]);

/** 融券池（演示） */
export const SHORT_POOL: { code: string; lendQty: number; fee: number }[] = withMock(
  MOCK_SHORT_POOL,
  [
    { code: '600519', lendQty: 12000, fee: 0.32 },
    { code: '601318', lendQty: 88000, fee: 0.18 },
    { code: '300750', lendQty: 0, fee: 0 },
  ],
);

/** 两融规则说明 */
export const MARGIN_RULES = [
  { label: '融资买入', value: '以信用额度买入，A股专有' },
  { label: '融券卖出', value: '借入证券卖出，需先有可用券源' },
  { label: '直接还款', value: '偿还融资本金与利息' },
  { label: '买券还券', value: '以买入的证券归还融券负债' },
  { label: '维持担保比例', value: '低于 130% 触发追缴' },
  { label: '适用范围', value: '仅支持 A股，港股、美股暂不支持' },
];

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

export const PLACEMENTS: PlacementItem[] = withMock(MOCK_PLACEMENTS, [
  {
    code: '90001',
    name: '星海智能 基石配售',
    market: 'HK',
    price: 32.8,
    winRate: 12.5,
    total: '5,000万股',
    progress: 72,
    deadline: '10-28',
    subscribed: false,
  },
  {
    code: '688921',
    name: '芯源微电 战略配售',
    market: 'CN',
    price: 21.0,
    winRate: 8.36,
    total: '3,600万股',
    progress: 45,
    deadline: '10-30',
    subscribed: false,
  },
  {
    code: '90002',
    name: '安和医疗 锚定配售',
    market: 'HK',
    price: 18.6,
    winRate: 3.18,
    total: '8,800万股',
    progress: 91,
    deadline: '10-29',
    subscribed: false,
  },
  {
    code: '301301',
    name: '华东新材 定增配售',
    market: 'CN',
    price: 15.32,
    winRate: 21.4,
    total: '2.6亿股',
    progress: 33,
    deadline: '11-02',
    subscribed: false,
  },
]);
