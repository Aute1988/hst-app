/**
 * 行情演示数据（自原型 `index.html` 的 `Q` 字典迁移）
 *
 * ⚠️ **价格基线（唯一权威来源）**
 *
 *   原型 `index.html` 的 `tick()` 每 1500ms 用 `Math.random()` 改写价格，
 *   而 `组件` 目录下的静态金标页是**某一次 tick 之后的快照**
 *   （例：`300750` 金标 `388.61` = 原型基线 `388.60` 跳动一次的结果）。
 *
 *   本文件的 `p`（最新价）采用**金标页快照值**，
 *   `prev`（昨收）采用**原型 `q()` 基线的 `p - chg`**，
 *   两者组合与金标页展示的涨跌幅**完全自洽**
 *   （例：300750 `(388.61-378.74)/378.74 = +2.61%` ≡ 金标页 `+2.61%`）。
 *
 *   基线表由 `scripts/gen-quote-baseline.mjs` 生成、
 *   `scripts/check-quote-baseline.mjs` 校验，改动行情后必须重跑这两条命令。
 */
import type { Quote, MarketKey } from '../types/market';
import { SECTOR_QUOTES } from './sectorStocks';
import { MOCK_QUOTES, MOCK_IPO_LIST } from './mockData';
import { mockEnabled, withMock } from '../utils/mock';

function q(
  code: string,
  name: string,
  p: number,
  chg: number,
  mkt: MarketKey,
  o: {
    d?: number;
    idx?: boolean;
    vol?: number;
    exch?: string;
    /**
     * 昨收（prev）
     *
     * ⚠️ 默认值 = `p - chg`。
     *   当 `p` 采用金标快照价时，必须显式传入原型基线的 `prev`，
     *   否则涨跌额 / 涨跌幅会与金标页对不上。
     */
    prev?: number;
    /** 成交量（股） */
    volume?: number;
    /** 成交额 */
    amount?: number;
    /** 市值展示文本 */
    mktCap?: string;
    /** 市盈率 */
    pe?: number;
    /** 换手率 */
    turnover?: number;
    /** 指数成分权重（%） */
    weight?: number;
  } = {},
): Quote {
  return {
    code,
    name,
    mkt,
    exch: o.exch,
    p,
    prev: o.prev ?? Number((p - chg).toFixed(4)),
    d: o.d ?? 2,
    idx: o.idx,
    live: mkt !== 'US',
    vol: o.vol ?? 0.0006,
    open: Number((p - chg * 0.4).toFixed(4)),
    high: Number((p + Math.abs(chg) * 0.8).toFixed(4)),
    low: Number((p - Math.abs(chg) * 1.2).toFixed(4)),
    volume: o.volume ?? Math.round(1e6 + Math.abs(chg) * 1e4),
    amount: o.amount ?? Math.round(1e8 + Math.abs(chg) * 1e6),
    marketCap: Math.round(1e11 + Math.abs(chg) * 1e9),
    mktCap: o.mktCap ?? capText(Math.round(1e11 + Math.abs(chg) * 1e9)),
    pe: o.pe,
    turnover: o.turnover ?? Number((Math.abs(chg) * 0.08).toFixed(2)),
    weight: o.weight,
    avg: Number((p - chg * 0.15).toFixed(4)),
  };
}

/** 市值文本：按亿 / 万亿换算 */
function capText(v: number): string {
  if (v >= 1e12) return `${(v / 1e12).toFixed(2)}万亿`;
  if (v >= 1e8) return `${Math.round(v / 1e8)}亿`;
  return `${Math.round(v / 1e4)}万`;
}

/** 行情字典 */
export const QUOTES: Record<string, Quote> = {
  /* 指数 */
  HSI: q('HSI', '恒生指数', 23094.63, 159.95, 'HK', { prev: 22934.68, idx: true }),
  HSTECH: q('HSTECH', '恒生科技指数', 3873.54, 79.61, 'HK', { prev: 3793.93, idx: true }),
  HSIF: q('HSIF', '恒指当月期货', 23110, 4, 'HK', { prev: 23106, idx: true, d: 0 }),
  HSCEI: q('HSCEI', '国企指数', 8318.47, 66.14, 'HK', { prev: 8252.33, idx: true }),
  DJI: q('DJI', '道琼斯指数', 52215.16, -652.82, 'US', { prev: 52867.98, idx: true }),
  IXIC: q('IXIC', '纳斯达克指数', 25955.34, -53.52, 'US', { prev: 26008.86, idx: true }),
  SPX: q('SPX', '标普500指数', 7623.68, -39.75, 'US', { prev: 7663.43, idx: true }),
  SH: q('SH', '上证指数', 3692.73, 34.7, 'CN', { prev: 3658.03, idx: true }),
  SZ: q('SZ', '深证成指', 11683.15, 325.83, 'CN', { prev: 11357.32, idx: true }),
  CYB: q('CYB', '创业板指', 2687.37, 110.47, 'CN', { prev: 2576.9, idx: true }),
  KC50: q('KC50', '科创50', 1287.06, 35.82, 'CN', { prev: 1251.24, idx: true }),

  /* 港股个股 */
  '00700': q('00700', '腾讯控股', 612.19, 8.19, 'HK', {
    prev: 604,
    exch: 'HK',
    mktCap: '3.6万亿',
  }),
  '09988': q('09988', '阿里巴巴-W', 168.44, 4.24, 'HK', { prev: 164.2, exch: 'HK' }),
  '03690': q('03690', '美团-W', 102.88, -1.32, 'HK', { prev: 104.2, exch: 'HK' }),
  '01810': q('01810', '小米集团-W', 52.33, 1.63, 'HK', { prev: 50.7, exch: 'HK' }),
  '09992': q('09992', '泡泡玛特', 248.87, 9.47, 'HK', { prev: 239.4, exch: 'HK' }),
  '00388': q('00388', '香港交易所', 426.69, 3.09, 'HK', { prev: 423.6, exch: 'HK' }),
  '00939': q('00939', '建设银行', 8.12, 0.18, 'HK', { prev: 7.94, exch: 'HK' }),
  '02318': q('02318', '中国平安', 58.4, 0.62, 'HK', { prev: 57.78, exch: 'HK' }),
  '00857': q('00857', '中国石油股份', 8.36, 0.11, 'HK', { prev: 8.25, exch: 'HK' }),
  '01299': q('01299', '友邦保险', 58.9, 1.35, 'HK', { prev: 57.55, exch: 'HK' }),
  '09618': q('09618', '京东集团-SW', 138.22, 2.41, 'HK', { prev: 135.81, exch: 'HK' }),

  /* 美股个股 */
  AAPL: q('AAPL', '苹果', 262.82, -1.43, 'US', { prev: 264.25, exch: 'US' }),
  NVDA: q('NVDA', '英伟达', 186.26, -2.15, 'US', { prev: 188.41, exch: 'US' }),
  TSLA: q('TSLA', '特斯拉', 448.98, 6.38, 'US', { prev: 442.6, exch: 'US' }),
  MSFT: q('MSFT', '微软', 520.54, -3.12, 'US', { prev: 523.66, exch: 'US' }),
  GOOGL: q('GOOGL', '谷歌A', 259.92, 1.04, 'US', { prev: 258.88, exch: 'US' }),
  AMZN: q('AMZN', '亚马逊', 231.45, 1.86, 'US', { prev: 229.59, exch: 'US' }),
  META: q('META', 'Meta', 715.6, 4.21, 'US', { prev: 711.39, exch: 'US' }),
  AVGO: q('AVGO', '博通', 341.28, -2.13, 'US', { prev: 343.41, exch: 'US' }),
  NFLX: q('NFLX', '奈飞', 1187.4, 9.62, 'US', { prev: 1177.78, exch: 'US' }),
  AMD: q('AMD', '超威半导体', 168.35, 2.87, 'US', { prev: 165.48, exch: 'US' }),

  /* A股个股 */
  '600519': q('600519', '贵州茅台', 1458.37, 12.67, 'CN', {
    prev: 1445.7,
    exch: 'SH',
    volume: 5474000,
    amount: 7982000000,
    mktCap: '4521亿',
    pe: 22.16,
    turnover: 0.44,
    weight: 3.13,
  }),
  '300750': q('300750', '宁德时代', 388.61, 9.87, 'CN', {
    prev: 378.74,
    exch: 'SZ',
    volume: 12860000,
    amount: 4998000000,
    mktCap: '8562亿',
    pe: 18.42,
    turnover: 0.56,
    weight: 2.44,
  }),
  '601318': q('601318', '中国平安', 57.75, 0.57, 'CN', {
    prev: 57.18,
    exch: 'SH',
    volume: 68200000,
    amount: 3938000000,
    mktCap: '1.10万亿',
    pe: 8.32,
    turnover: 0.66,
    weight: 1.85,
  }),
  '600036': q('600036', '招商银行', 41.28, 0.56, 'CN', { prev: 40.72, exch: 'SH' }),
  '601899': q('601899', '紫金矿业', 21.36, 0.42, 'CN', { prev: 20.94, exch: 'SH' }),
  '600900': q('600900', '长江电力', 30.18, 0.21, 'CN', { prev: 29.97, exch: 'SH' }),
  '601012': q('601012', '隆基绿能', 19.75, -0.36, 'CN', { prev: 20.11, exch: 'SH' }),
  '000858': q('000858', '五粮液', 138.62, -1.14, 'CN', { prev: 139.76, exch: 'SZ' }),
  '002594': q('002594', '比亚迪', 312.45, 3.28, 'CN', { prev: 309.17, exch: 'SZ' }),
  '600276': q('600276', '恒瑞医药', 52.88, 0.94, 'CN', { prev: 51.94, exch: 'SH' }),
};

/** 各市场指数列表 */
export const MK_IDX: Record<MarketKey, string[]> = {
  CN: ['SH', 'SZ', 'CYB', 'KC50'],
  HK: ['HSI', 'HSTECH', 'HSIF', 'HSCEI'],
  US: ['DJI', 'IXIC', 'SPX'],
};

/**
 * 统一查找个股行情 —— **先查主行情表 `QUOTES`，再查板块成分股表**。
 *
 * ⚠️ 为什么需要这个入口：
 *   行业板块详情页（`SectorScreen`）的成分股来自 `src/data/sectorStocks.ts`
 *   （原型用 PRNG 造的虚构股名无法进个股行情页，故本项目为每个板块
 *   配置了真实 A 股标的）。这些标的不在 `QUOTES` 里 ——
 *   若不并入 `QUOTES`，搜索 / 选股器 / 交易大厅 / 榜单等页面
 *   的行数就会偏离原型（`QUOTES` 的股票集合是那些页面的唯一数据源）。
 *
 *   故：`QUOTES` 保持与原型 `Q` 字典 1:1 不变，
 *   需要展示「板块成分股」的地方统一走 `findQuote()`。
 */
export function findQuote(code: string): Quote | undefined {
  return QUOTES[code] ?? SECTOR_QUOTES[code] ?? (mockEnabled ? MOCK_QUOTES[code] : undefined);
}

/**
 * 「主行情表 + 板块成分股表 + Mock 补充表」的合并视图 —— 供实时行情 tick 遍历用。
 *
 * ⚠️ 仅用于**逐笔跳动**（`useLiveQuotes`）与「按 code 取行情」；
 *    页面级列表（搜索 / 选股器 / 交易大厅 / 榜单 / 两融 / 大宗交易）
 *    仍必须用 `QUOTES`，否则行数会偏离原型。
 */
export const ALL_QUOTES: Record<string, Quote> = {
  ...QUOTES,
  ...SECTOR_QUOTES,
  ...(mockEnabled ? MOCK_QUOTES : {}),
};

/** 非指数的股票（可交易）—— 原型 1:1 的审计基线 */
export const STOCK_CODES = Object.keys(QUOTES).filter((k) => !QUOTES[k].idx);

/**
 * **含 Mock 补充标的**的可交易股票代码表。
 *
 * ⚠️ 与 `STOCK_CODES` 的区别：
 *   - `STOCK_CODES` —— 原型 1:1 的可交易标的（审计基线，必须保持）；
 *   - `ALL_STOCK_CODES` —— 追加 `src/data/mockData.ts` 的补充标的，
 *     用于把「搜索 / 选股器 / 榜单 / 交易大厅」等列表填满，
 *     便于用户肉眼比对。审计模式（`?audit=1`）下自动退化为 `STOCK_CODES`。
 */
export const ALL_STOCK_CODES: string[] = mockEnabled
  ? [...STOCK_CODES, ...Object.keys(MOCK_QUOTES)]
  : [...STOCK_CODES];

/**
 * 顶部行情跑马灯指数列表 —— 对应原型 `index.html` `tickerHtml()`
 * 顺序严格一致：SH / SZ / CYB / KC50 / HSI / HSTECH / HSCEI / DJI / IXIC / SPX
 * （注意：不含 `HSIF` —— 恒指当月期货不在跑马灯中）
 */
export const TICKER_CODES = [
  'SH',
  'SZ',
  'CYB',
  'KC50',
  'HSI',
  'HSTECH',
  'HSCEI',
  'DJI',
  'IXIC',
  'SPX',
];

/** 按市场分组的股票（含 Mock 补充标的） */
export const STOCKS_BY_MKT: Record<MarketKey, string[]> = {
  CN: ALL_STOCK_CODES.filter((k) => (QUOTES[k] ?? MOCK_QUOTES[k])?.mkt === 'CN'),
  HK: ALL_STOCK_CODES.filter((k) => (QUOTES[k] ?? MOCK_QUOTES[k])?.mkt === 'HK'),
  US: ALL_STOCK_CODES.filter((k) => (QUOTES[k] ?? MOCK_QUOTES[k])?.mkt === 'US'),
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

export const IPO_LIST: IpoItem[] = withMock(MOCK_IPO_LIST, [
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
]);

/** 热门股票（各市场）—— 用户要求每市场显示 10 只 */
export const HOT_STOCKS: Record<MarketKey, string[]> = {
  CN: [
    '600519', '300750', '601318', '600036', '601899',
    '600900', '601012', '000858', '002594', '600276',
    ...(mockEnabled ? ['601398', '600030', '000651', '600887'] : []),
  ],
  HK: [
    '00700', '09988', '03690', '01810', '09992',
    '00388', '00939', '02318', '00857', '01299',
    ...(mockEnabled ? ['00941', '01088', '02020', '02333'] : []),
  ],
  US: [
    'AAPL', 'MSFT', 'NVDA', 'TSLA', 'GOOGL',
    'AMZN', 'META', 'AVGO', 'NFLX', 'AMD',
    ...(mockEnabled ? ['GOOG', 'CRM', 'ORCL', 'PLTR', 'COIN'] : []),
  ],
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

/**
 * 交易规则
 *
 * ⚠️ 用户需求 5：
 *   - **A 股**：保留「市价单 / 限价单」两个按钮，但**限价单也按市价成交**
 *     （提交时用实时价，不是用户输入的限价）。
 *   - **港股 / 美股**：**去掉「限价单」按钮**，只保留市价交易。
 *     （前端提交限价单后由后端延迟 3~10 秒撮合，前端不暴露限价入口。）
 *
 * ⇒ 只有 A 股 `limit: true`，港股 / 美股 `limit: false`。
 */
export const MARKET_RULES: Record<MarketKey, MarketRule> = {
  CN: { limit: true, market: true, ipo: true, margin: true },
  HK: { limit: false, market: true, ipo: true, margin: false },
  US: { limit: false, market: true, ipo: false, margin: false },
};
