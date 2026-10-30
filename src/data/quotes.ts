/**
 * 行情演示数据（自原型 `index.html` 的 `Q` 字典迁移）
 *
 * 所有行情、持仓、资金均为演示数据，接入真实接口后整体替换。
 */
import type { Quote, MarketKey } from '../types/market';

function q(
  code: string,
  name: string,
  p: number,
  chg: number,
  mkt: MarketKey,
  o: { d?: number; idx?: boolean; vol?: number } = {},
): Quote {
  return {
    code,
    name,
    mkt,
    p,
    prev: Number((p - chg).toFixed(4)),
    d: o.d ?? 2,
    idx: o.idx,
    live: mkt !== 'US',
    vol: o.vol ?? 0.0006,
    open: Number((p - chg * 0.4).toFixed(4)),
    high: Number((p + Math.abs(chg) * 0.8).toFixed(4)),
    low: Number((p - Math.abs(chg) * 1.2).toFixed(4)),
    volume: Math.round(1e6 + Math.abs(chg) * 1e4),
    amount: Math.round(1e8 + Math.abs(chg) * 1e6),
    marketCap: Math.round(1e11 + Math.abs(chg) * 1e9),
    turnover: Number((Math.abs(chg) * 0.08).toFixed(2)),
    avg: Number((p - chg * 0.15).toFixed(4)),
  };
}

/** 行情字典 */
export const QUOTES: Record<string, Quote> = {
  /* 指数 */
  HSI: q('HSI', '恒生指数', 23093.37, 158.69, 'HK', { idx: true }),
  HSTECH: q('HSTECH', '恒生科技指数', 3871.66, 77.73, 'HK', { idx: true }),
  HSIF: q('HSIF', '恒指当月期货', 23110, 4, 'HK', { idx: true, d: 0 }),
  HSCEI: q('HSCEI', '国企指数', 8312.45, 60.12, 'HK', { idx: true }),
  DJI: q('DJI', '道琼斯指数', 52215.16, -652.82, 'US', { idx: true }),
  IXIC: q('IXIC', '纳斯达克指数', 25955.34, -53.52, 'US', { idx: true }),
  SPX: q('SPX', '标普500指数', 7623.68, -39.75, 'US', { idx: true }),
  SH: q('SH', '上证指数', 3690.48, 32.45, 'CN', { idx: true }),
  SZ: q('SZ', '深证成指', 11673.83, 316.51, 'CN', { idx: true }),
  CYB: q('CYB', '创业板指', 2684.1, 107.2, 'CN', { idx: true }),
  KC50: q('KC50', '科创50', 1286.42, 35.18, 'CN', { idx: true }),

  /* 港股个股 */
  '00700': q('00700', '腾讯控股', 612.5, 8.5, 'HK'),
  '09988': q('09988', '阿里巴巴-W', 168.3, 4.1, 'HK'),
  '03690': q('03690', '美团-W', 102.8, -1.4, 'HK'),
  '01810': q('01810', '小米集团-W', 52.35, 1.65, 'HK'),
  '09992': q('09992', '泡泡玛特', 248.6, 9.2, 'HK'),
  '00388': q('00388', '香港交易所', 426.8, 3.2, 'HK'),

  /* 美股个股 */
  AAPL: q('AAPL', '苹果', 262.82, -1.43, 'US'),
  NVDA: q('NVDA', '英伟达', 186.26, -2.15, 'US'),
  TSLA: q('TSLA', '特斯拉', 448.98, 6.38, 'US'),
  MSFT: q('MSFT', '微软', 520.54, -3.12, 'US'),
  GOOGL: q('GOOGL', '谷歌A', 259.92, 1.04, 'US'),

  /* A股个股 */
  '600519': q('600519', '贵州茅台', 1458.0, 12.3, 'CN'),
  '300750': q('300750', '宁德时代', 388.6, 9.86, 'CN'),
  '601318': q('601318', '中国平安', 57.82, 0.64, 'CN'),
};

/** 各市场指数列表 */
export const MK_IDX: Record<MarketKey, string[]> = {
  CN: ['SH', 'SZ', 'CYB', 'KC50'],
  HK: ['HSI', 'HSTECH', 'HSIF', 'HSCEI'],
  US: ['DJI', 'IXIC', 'SPX'],
};

/** 非指数的股票（可交易） */
export const STOCK_CODES = Object.keys(QUOTES).filter((k) => !QUOTES[k].idx);

/** 按市场分组的股票 */
export const STOCKS_BY_MKT: Record<MarketKey, string[]> = {
  CN: STOCK_CODES.filter((k) => QUOTES[k].mkt === 'CN'),
  HK: STOCK_CODES.filter((k) => QUOTES[k].mkt === 'HK'),
  US: STOCK_CODES.filter((k) => QUOTES[k].mkt === 'US'),
};

/** 市场涨跌分布（演示数据） */
export const DISTRIBUTION: Record<MarketKey, { label: string; count: number }[]> = {
  CN: [
    { label: '涨停', count: 140 },
    { label: '≥7', count: 259 },
    { label: '7~5', count: 268 },
    { label: '5~3', count: 780 },
    { label: '3~0', count: 2890 },
    { label: '0', count: 156 },
    { label: '0~-3', count: 697 },
    { label: '-3~-5', count: 98 },
    { label: '-5~-7', count: 46 },
    { label: '≤-7', count: 46 },
    { label: '跌停', count: 18 },
  ],
  HK: [
    { label: '涨停', count: 12 },
    { label: '≥7', count: 34 },
    { label: '7~5', count: 52 },
    { label: '5~3', count: 118 },
    { label: '3~0', count: 486 },
    { label: '0', count: 64 },
    { label: '0~-3', count: 142 },
    { label: '-3~-5', count: 38 },
    { label: '-5~-7', count: 16 },
    { label: '≤-7', count: 8 },
    { label: '跌停', count: 2 },
  ],
  US: [
    { label: '涨停', count: 22 },
    { label: '≥7', count: 48 },
    { label: '7~5', count: 76 },
    { label: '5~3', count: 164 },
    { label: '3~0', count: 612 },
    { label: '0', count: 88 },
    { label: '0~-3', count: 205 },
    { label: '-3~-5', count: 71 },
    { label: '-5~-7', count: 29 },
    { label: '≤-7', count: 11 },
    { label: '跌停', count: 3 },
  ],
};

/** 行业板块（演示数据） */
export interface SectorItem {
  name: string;
  change: number;
  leader: string;
  leaderChange: number;
}

export const SECTORS: Record<MarketKey, SectorItem[]> = {
  CN: [
    { name: '自动化设备', change: 7.82, leader: '奥普特', leaderChange: 20.0 },
    { name: '软件开发', change: 6.23, leader: '汇金科技', leaderChange: 20.0 },
    { name: '电机II', change: 6.2, leader: '华阳智能', leaderChange: 20.0 },
  ],
  HK: [
    { name: '半导体', change: 4.12, leader: '中芯国际', leaderChange: 8.6 },
    { name: '汽车零部件', change: 3.45, leader: '理想汽车', leaderChange: 6.2 },
    { name: '物业管理', change: 2.87, leader: '碧桂园服务', leaderChange: 5.1 },
  ],
  US: [
    { name: '半导体', change: 3.92, leader: '英伟达', leaderChange: 5.2 },
    { name: '软件服务', change: 2.64, leader: '微软', leaderChange: 4.1 },
    { name: '生物科技', change: 1.98, leader: '礼来制药', leaderChange: 3.3 },
  ],
};

/** 港股 IPO 信息卡 */
export interface IpoItem {
  code: string;
  name: string;
  price: number;
  lotSize: number;
  winRate: number;
  deadline: string;
  status: 'open' | 'pending' | 'listed';
  market: MarketKey;
}

export const IPO_LIST: IpoItem[] = [
  {
    code: '09866',
    name: '康诺亚',
    price: 12.6,
    lotSize: 200,
    winRate: 32.5,
    deadline: '10-31 12:00',
    status: 'open',
    market: 'HK',
  },
  {
    code: '06626',
    name: '越秀地产',
    price: 8.85,
    lotSize: 400,
    winRate: 45.2,
    deadline: '10-30 12:00',
    status: 'open',
    market: 'HK',
  },
  {
    code: '301293',
    name: '三博脑科',
    price: 38.5,
    lotSize: 100,
    winRate: 0.032,
    deadline: '10-30 12:00',
    status: 'open',
    market: 'CN',
  },
  {
    code: '688981',
    name: '中芯国际',
    price: 52.8,
    lotSize: 500,
    winRate: 0.048,
    deadline: '10-29 12:00',
    status: 'pending',
    market: 'CN',
  },
  {
    code: '09633',
    name: '禾迈股份',
    price: 21.3,
    lotSize: 200,
    winRate: 28.4,
    deadline: '10-28 12:00',
    status: 'listed',
    market: 'HK',
  },
];

/** 热门股票（各市场） */
export const HOT_STOCKS: Record<MarketKey, string[]> = {
  CN: ['600519', '300750', '601318'],
  HK: ['00700', '09988', '03690'],
  US: ['AAPL', 'MSFT', 'NVDA', 'TSLA', 'GOOGL'],
};

/** 交易规则 */
export interface MarketRule {
  /** 是否支持限价单 */
  limit: boolean;
  /** 是否支持市价单 */
  market: boolean;
  /** 是否支持新股申购 */
  ipo: boolean;
  /** 是否支持融资融券 */
  margin: boolean;
}

export const MARKET_RULES: Record<MarketKey, MarketRule> = {
  CN: { limit: true, market: true, ipo: true, margin: true },
  HK: { limit: false, market: true, ipo: true, margin: false },
  US: { limit: false, market: true, ipo: false, margin: false },
};
