/**
 * Mock 数据集 —— **仅用于演示 / 人工比对**，不参与「原型 ↔ RN」1:1 审计。
 *
 * ## 设计原则
 *
 * 1. **不改动原型已有的基础数据**（`src/data/*.ts` 里的 `BASE_*` 保持 1:1），
 *    所有补充数据集中在本文件，由 `withMock()` 按开关拼装。
 * 2. 审计模式（`?audit=1`）下自动关闭 —— 见 `src/utils/mock.ts`。
 * 3. 数据**风格与原型一致**（同样的字段语义、量级、合理性），
 *    便于用户一眼看出「这一行渲染得对不对」。
 *
 * ## 覆盖的页面
 *
 * | 数据源            | 页面                                   |
 * | ----------------- | ---------------------- |
 * | `QUOTES` 补充      | 市场 / 自选 / 搜索 / 选股 / 交易大厅 / 榜单 / 详情 |
 * | `IPO_LIST` 补充    | 新股 IPO（我的新股）     |
 * | `PRE/POST_MARKET` | 盘前盘后榜               |
 * | `BLOCK_TRADES`    | 大宗交易                 |
 * | `MARGIN_*`        | 融资融券                 |
 * | `PLACEMENTS`      | 战略配售                 |
 * | `HOLDINGS`        | 我的资产                 |
 * | `FEE_SEED`        | 资金明细 / 手续费明细       |
 * | `ACTIVITIES`      | 活动中心                 |
 * | `EARNINGS_LIST`   | 财报日历                 |
 * | `FLASH_ITEMS`     | 7x24 快讯                |
 * | `DEPOSIT_CHANNELS`| 资金存入                 |
 * | `FAQ_ENTRIES`     | 帮助中心                 |
 * | `CUSTOMER_KB`     | 在线客服                 |
 */

import type { Quote } from '../types/market';

/* ------------------------------------------------------------------ *
 * 行情补充 —— 在原型 1:1 的 `QUOTES` 之外新增标的
 * ------------------------------------------------------------------ */

/**
 * 补充行情（Mock）
 *
 * ⚠️ 字段与 `src/data/quotes.ts` 的 `q()` 产出一致，
 *    这里直接给出完整对象，避免依赖 `q()` 的推导逻辑。
 *
 * ⚠️ 这些是**新增**标的（原型的 `Q` 字典里没有），
 *    只在 mock 开启时并入 `ALL_QUOTES`，
 *    便于把「搜索 / 自选 / 选股器 / 榜单」等列表填满。
 */
export const MOCK_QUOTES: Record<string, Quote> = {
  /* ---- A股 ---- */
  '601398': {
    code: '601398', name: '工商银行', mkt: 'CN', exch: 'SH',
    p: 6.85, prev: 6.78, d: 2, live: true,
    vol: 0.0004, open: 6.8, high: 6.92, low: 6.76,
    volume: 186000000, amount: 1280000000, marketCap: 2450000000000,
    mktCap: '2.45万亿', pe: 6.12, turnover: 0.18, avg: 6.83,
  } as unknown as Quote,
  '600030': {
    code: '600030', name: '中信证券', mkt: 'CN', exch: 'SH',
    p: 27.36, prev: 26.98, d: 2, live: true,
    vol: 0.0009, open: 27.02, high: 27.68, low: 26.86,
    volume: 68400000, amount: 1860000000, marketCap: 406000000000,
    mktCap: '4060亿', pe: 15.28, turnover: 0.31, avg: 27.21,
  } as unknown as Quote,
  '000651': {
    code: '000651', name: '格力电器', mkt: 'CN', exch: 'SZ',
    p: 43.62, prev: 44.08, d: 2, live: true,
    vol: 0.0007, open: 43.95, high: 44.32, low: 43.38,
    volume: 42600000, amount: 1840000000, marketCap: 234000000000,
    mktCap: '2340亿', pe: 7.86, turnover: 0.42, avg: 43.71,
  } as unknown as Quote,
  '600887': {
    code: '600887', name: '伊利股份', mkt: 'CN', exch: 'SH',
    p: 28.15, prev: 28.4, d: 2, live: true,
    vol: 0.0005, open: 28.32, high: 28.68, low: 27.96,
    volume: 52800000, amount: 1480000000, marketCap: 1790000000000,
    mktCap: '1.79万亿', pe: 18.42, turnover: 0.28, avg: 28.06,
  } as unknown as Quote,
  '002415': {
    code: '002415', name: '海康威视', mkt: 'CN', exch: 'SZ',
    p: 31.24, prev: 30.86, d: 2, live: true,
    vol: 0.0006, open: 30.92, high: 31.68, low: 30.72,
    volume: 46200000, amount: 1430000000, marketCap: 2890000000000,
    mktCap: '2.89万亿', pe: 19.56, turnover: 0.33, avg: 31.02,
  } as unknown as Quote,
  '601888': {
    code: '601888', name: '中国中免', mkt: 'CN', exch: 'SH',
    p: 72.46, prev: 73.92, d: 2, live: true,
    vol: 0.0011, open: 73.18, high: 74.32, low: 71.85,
    volume: 24800000, amount: 1780000000, marketCap: 1480000000000,
    mktCap: '1.48万亿', pe: 21.34, turnover: 0.36, avg: 72.08,
  } as unknown as Quote,
  '300059': {
    code: '300059', name: '东方财富', mkt: 'CN', exch: 'SZ',
    p: 21.86, prev: 21.42, d: 2, live: true,
    vol: 0.0014, open: 21.5, high: 22.24, low: 21.28,
    volume: 168000000, amount: 3620000000, marketCap: 3480000000000,
    mktCap: '3.48万亿', pe: 38.62, turnover: 0.82, avg: 21.64,
  } as unknown as Quote,

  /* ---- 港股 ---- */
  '00941': {
    code: '00941', name: '中国移动', mkt: 'HK', exch: 'HK',
    p: 82.35, prev: 81.9, d: 2, live: true,
    vol: 0.0003, open: 82.0, high: 83.1, low: 81.72,
    volume: 18400000, amount: 1510000000, marketCap: 1640000000000,
    mktCap: '1.64万亿', pe: 12.18, turnover: 0.05, avg: 82.16,
  } as unknown as Quote,
  '01088': {
    code: '01088', name: '中国神华', mkt: 'HK', exch: 'HK',
    p: 38.62, prev: 38.14, d: 2, live: true,
    vol: 0.0004, open: 38.28, high: 39.05, low: 38.06,
    volume: 12600000, amount: 486000000, marketCap: 765000000000,
    mktCap: '7650亿', pe: 8.92, turnover: 0.07, avg: 38.44,
  } as unknown as Quote,
  '02020': {
    code: '02020', name: '安踏体育', mkt: 'HK', exch: 'HK',
    p: 92.45, prev: 93.68, d: 2, live: true,
    vol: 0.0008, open: 93.42, high: 94.16, low: 91.86,
    volume: 8600000, amount: 796000000, marketCap: 263000000000,
    mktCap: '2630亿', pe: 17.42, turnover: 0.11, avg: 92.28,
  } as unknown as Quote,
  '02333': {
    code: '02333', name: '长城汽车', mkt: 'HK', exch: 'HK',
    p: 14.28, prev: 14.05, d: 2, live: true,
    vol: 0.0012, open: 14.08, high: 14.56, low: 13.94,
    volume: 48600000, amount: 692000000, marketCap: 138000000000,
    mktCap: '1380亿', pe: 10.24, turnover: 0.34, avg: 14.16,
  } as unknown as Quote,
  '06618': {
    code: '06618', name: '京东健康', mkt: 'HK', exch: 'HK',
    p: 42.86, prev: 42.32, d: 2, live: true,
    vol: 0.0009, open: 42.4, high: 43.28, low: 42.06,
    volume: 14200000, amount: 608000000, marketCap: 172000000000,
    mktCap: '1720亿', pe: 15.68, turnover: 0.14, avg: 42.64,
  } as unknown as Quote,

  /* ---- 美股 ---- */
  'GOOG': {
    code: 'GOOG', name: '谷歌C', mkt: 'US', exch: 'US',
    p: 261.34, prev: 259.68, d: 2, live: true,
    vol: 0.0004, open: 259.92, high: 262.48, low: 259.12,
    volume: 4280000, amount: 1120000000, marketCap: 3180000000000,
    mktCap: '3.18万亿', pe: 22.86, turnover: 0.34, avg: 260.72,
  } as unknown as Quote,
  'CRM': {
    code: 'CRM', name: '赛富时', mkt: 'US', exch: 'US',
    p: 268.42, prev: 272.18, d: 2, live: true,
    vol: 0.0006, open: 271.24, high: 272.86, low: 266.42,
    volume: 6820000, amount: 1830000000, marketCap: 2580000000000,
    mktCap: '2.58万亿', pe: 46.28, turnover: 0.52, avg: 269.86,
  } as unknown as Quote,
  'ORCL': {
    code: 'ORCL', name: '甲骨文', mkt: 'US', exch: 'US',
    p: 142.68, prev: 141.24, d: 2, live: true,
    vol: 0.0007, open: 141.48, high: 143.92, low: 140.86,
    volume: 9240000, amount: 1320000000, marketCap: 3980000000000,
    mktCap: '3.98万亿', pe: 42.16, turnover: 0.61, avg: 142.24,
  } as unknown as Quote,
  'PLTR': {
    code: 'PLTR', name: 'Palantir', mkt: 'US', exch: 'US',
    p: 62.48, prev: 60.12, d: 2, live: true,
    vol: 0.0018, open: 60.42, high: 63.24, low: 59.86,
    volume: 68400000, amount: 4260000000, marketCap: 1420000000000,
    mktCap: '1.42万亿', pe: 186.42, turnover: 1.24, avg: 62.28,
  } as unknown as Quote,
  'COIN': {
    code: 'COIN', name: 'Coinbase', mkt: 'US', exch: 'US',
    p: 248.36, prev: 252.84, d: 2, live: true,
    vol: 0.0021, open: 251.62, high: 254.28, low: 246.18,
    volume: 12400000, amount: 3080000000, marketCap: 618000000000,
    mktCap: '6180亿', pe: 42.68, turnover: 0.94, avg: 249.42,
  } as unknown as Quote,
};

/* ------------------------------------------------------------------ *
 * 新股 IPO（补充）
 * ------------------------------------------------------------------ */

export interface MockIpoItem {
  code: string;
  name: string;
  price: number;
  lotSize: number;
  winRate: number;
  deadline: string;
  status: 'open' | 'pending' | 'listed';
  market: 'CN' | 'HK' | 'US';
}

/** 新股 IPO 补充条目 */
export const MOCK_IPO_LIST: MockIpoItem[] = [
  { code: '09626', name: '哔哩哔哩-W', price: 168.4, lotSize: 100, winRate: 24.8, deadline: '11-05 12:00', status: 'open', market: 'HK' },
  { code: '301536', name: '星宸科技', price: 28.6, lotSize: 200, winRate: 0.028, deadline: '11-05 12:00', status: 'open', market: 'CN' },
  { code: '09888', name: '百度集团-SW', price: 92.6, lotSize: 100, winRate: 38.6, deadline: '11-07 12:00', status: 'open', market: 'HK' },
  { code: '688702', name: '盛科通信', price: 45.2, lotSize: 500, winRate: 0.041, deadline: '11-06 12:00', status: 'pending', market: 'CN' },
  { code: '001389', name: '广联机械', price: 18.9, lotSize: 1000, winRate: 0.035, deadline: '11-07 12:00', status: 'pending', market: 'CN' },
  { code: '002873', name: '新天科技', price: 12.4, lotSize: 1500, winRate: 0.052, deadline: '11-11 12:00', status: 'pending', market: 'CN' },
  { code: '301629', name: '科净源', price: 36.8, lotSize: 200, winRate: 0.019, deadline: '11-12 12:00', status: 'pending', market: 'CN' },
];

/* ------------------------------------------------------------------ *
 * 盘前盘后（补充）
 * ------------------------------------------------------------------ */

export interface MockPrePostItem {
  code: string;
  prePrice: number;
  prePct: number;
  closePrice: number;
}

/** 盘前补充 */
export const MOCK_PRE_MARKET: MockPrePostItem[] = [
  { code: 'AMZN', prePrice: 233.18, prePct: 0.75, closePrice: 231.45 },
  { code: 'META', prePrice: 719.22, prePct: 0.51, closePrice: 715.6 },
  { code: 'AVGO', prePrice: 343.9, prePct: 0.77, closePrice: 341.28 },
  { code: 'NFLX', prePrice: 1194.2, prePct: 0.57, closePrice: 1187.4 },
  { code: 'AMD', prePrice: 169.44, prePct: 0.65, closePrice: 168.35 },
];

/** 盘后补充 */
export const MOCK_POST_MARKET: MockPrePostItem[] = [
  { code: 'AMZN', prePrice: 232.1, prePct: 0.28, closePrice: 231.45 },
  { code: 'META', prePrice: 716.88, prePct: 0.18, closePrice: 715.6 },
  { code: 'AVGO', prePrice: 341.9, prePct: 0.18, closePrice: 341.28 },
  { code: 'NFLX', prePrice: 1189.6, prePct: 0.19, closePrice: 1187.4 },
  { code: 'AMD', prePrice: 168.72, prePct: 0.22, closePrice: 168.35 },
];

/* ------------------------------------------------------------------ *
 * 大宗交易（补充）
 * ------------------------------------------------------------------ */

export interface MockBlockTradeItem {
  code: string;
  buyer: string;
  price: number;
  premium: number;
  amount: number;
}

/** 大宗交易补充 */
export const MOCK_BLOCK_TRADES: MockBlockTradeItem[] = [
  { code: '600036', buyer: '机构专用', price: 41.02, premium: -0.63, amount: 1.28 },
  { code: '601899', buyer: '广发证券深圳', price: 21.58, premium: 1.03, amount: 2.46 },
  { code: '600900', buyer: '机构专用', price: 30.05, premium: -0.43, amount: 3.72 },
  { code: '002594', buyer: '中信证券总部', price: 310.88, premium: -0.5, amount: 5.18 },
  { code: '000858', buyer: '国泰君安深圳', price: 139.2, premium: 0.42, amount: 1.86 },
  { code: '01810', buyer: '高盛香港', price: 52.86, premium: 1.01, amount: 3.42 },
  { code: '01299', buyer: '机构专用', price: 58.62, premium: -0.48, amount: 1.24 },
  { code: 'AMZN', buyer: '机构专用', price: 232.9, premium: 0.63, amount: 2.24 },
];

/* ------------------------------------------------------------------ *
 * 融资融券（补充）
 * ------------------------------------------------------------------ */

export interface MockMarginTarget {
  code: string;
  ratio: number;
}

/** 融资标的补充 */
export const MOCK_MARGIN_TARGETS: MockMarginTarget[] = [
  { code: '600036', ratio: 8.5 },
  { code: '601899', ratio: 6.2 },
  { code: '600900', ratio: 4.8 },
  { code: '002594', ratio: 5.4 },
  { code: '000858', ratio: 7.1 },
  { code: '600276', ratio: 6.8 },
];

/** 融券标的补充 */
export const MOCK_SHORT_POOL: { code: string; lendQty: number; fee: number }[] = [
  { code: '600036', lendQty: 12000, fee: 1.2 },
  { code: '600519', lendQty: 800, fee: 3.5 },
  { code: '002594', lendQty: 5600, fee: 2.1 },
  { code: '300750', lendQty: 4300, fee: 2.6 },
  { code: '000858', lendQty: 9600, fee: 1.6 },
];

/* ------------------------------------------------------------------ *
 * 战略配售（补充）
 * ------------------------------------------------------------------ */

export interface MockPlacementItem {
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

/** 战略配售补充 */
export const MOCK_PLACEMENTS: MockPlacementItem[] = [
  { code: '90003', name: '云智出行 基石配售', market: 'HK', price: 24.6, winRate: 6.42, total: '4,200万股', progress: 58, deadline: '11-06', subscribed: false },
  { code: '688702', name: '盛科通信 战略配售', market: 'CN', price: 45.2, winRate: 4.28, total: '5,800万股', progress: 24, deadline: '11-08', subscribed: false },
  { code: '90004', name: '康和医疗 锚定配售', market: 'HK', price: 11.86, winRate: 12.75, total: '1.2亿股', progress: 81, deadline: '11-05', subscribed: false },
  { code: '001389', name: '广联机械 定增配售', market: 'CN', price: 18.9, winRate: 18.6, total: '6,400万股', progress: 17, deadline: '11-12', subscribed: false },
];

/* ------------------------------------------------------------------ *
 * 持仓 / 资金（补充）
 * ------------------------------------------------------------------ */

export interface MockHoldingItem {
  code: string;
  name: string;
  market: 'CN' | 'HK' | 'US';
  qty: number;
  /** 成本价 */
  cost: number;
}

/** 持仓补充 */
export const MOCK_HOLDINGS: MockHoldingItem[] = [
  { code: '600036', name: '招商银行', market: 'CN', qty: 2000, cost: 38.42 },
  { code: '601899', name: '紫金矿业', market: 'CN', qty: 8000, cost: 19.65 },
  { code: '600900', name: '长江电力', market: 'CN', qty: 5000, cost: 29.1 },
  { code: '002594', name: '比亚迪', market: 'CN', qty: 200, cost: 296.5 },
  { code: '000858', name: '五粮液', market: 'CN', qty: 300, cost: 142.8 },
  { code: '600276', name: '恒瑞医药', market: 'CN', qty: 600, cost: 49.6 },
  { code: '09988', name: '阿里巴巴-W', market: 'HK', qty: 800, cost: 172.4 },
  { code: '03690', name: '美团-W', market: 'HK', qty: 500, cost: 98.2 },
  { code: 'AAPL', name: '苹果', market: 'US', qty: 60, cost: 248.6 },
  { code: 'MSFT', name: '微软', market: 'US', qty: 40, cost: 486.2 },
];

/* ------------------------------------------------------------------ *
 * 费用流水（补充）
 * ------------------------------------------------------------------ */

export interface MockFeeSeedRow {
  id: string;
  /** 买卖方向（'买入' / '卖出'） */
  t: string;
  name: string;
  code: string;
  p: number;
  n: number;
  /** 距今天数 */
  day: number;
}

/** 资金/手续费明细补充 */
export const MOCK_FEE_SEED: MockFeeSeedRow[] = [
  { id: 'mock0', t: '买入', name: '招商银行', code: '600036', p: 41.02, n: 500, day: 0.4 },
  { id: 'mock1', t: '卖出', name: '腾讯控股', code: '00700', p: 614.5, n: 200, day: 0.8 },
  { id: 'mock2', t: '买入', name: '苹果', code: 'AAPL', p: 261.4, n: 50, day: 1.2 },
  { id: 'mock3', t: '买入', name: '紫金矿业', code: '601899', p: 21.18, n: 3000, day: 1.8 },
  { id: 'mock4', t: '卖出', name: '比亚迪', code: '002594', p: 315.6, n: 100, day: 2.4 },
  { id: 'mock5', t: '买入', name: '英伟达', code: 'NVDA', p: 184.9, n: 30, day: 3.6 },
  { id: 'mock6', t: '卖出', name: '小米集团-W', code: '01810', p: 52.8, n: 800, day: 4.2 },
  { id: 'mock7', t: '买入', name: '长江电力', code: '600900', p: 30.02, n: 1000, day: 5.4 },
];

/* ------------------------------------------------------------------ *
 * 活动中心（补充）
 * ------------------------------------------------------------------ */

export interface MockActivityItem {
  id: string;
  title: string;
  desc: string;
  deadline: string;
  /** 渐变色 */
  colors: [string, string];
  /** 是否已参与 */
  joined: boolean;
}

/** 活动补充 */
export const MOCK_ACTIVITIES: MockActivityItem[] = [
  {
    id: 'm1',
    title: '模拟交易大赛 · 十一期',
    desc: '累计模拟盈亏前三名瓜分 30 万模拟奖金',
    deadline: '11-30 截止',
    colors: ['#FF8A3D', '#FF5A3C'],
    joined: false,
  },
  {
    id: 'm2',
    title: '港美股新人礼包',
    desc: '首次开通港美股账户送 88 港元模拟券',
    deadline: '11-08 截止',
    colors: ['#C08A2A', '#F1D184'],
    joined: false,
  },
  {
    id: 'm3',
    title: '期权体验官招募',
    desc: '零门槛体验期权策略组合，赢取模拟期权账户',
    deadline: '11-12 开启',
    colors: ['#5B8CFF', '#8AB4FF'],
    joined: false,
  },
  {
    id: 'm4',
    title: '双十一费率优惠',
    desc: '活动期间港股佣金费率低至 0.01%',
    deadline: '11-11 开启',
    colors: ['#7B61FF', '#B49BFF'],
    joined: false,
  },
];

/* ------------------------------------------------------------------ *
 * 财报日历（补充）
 * ------------------------------------------------------------------ */

export interface MockEarningsItem {
  code: string;
  name: string;
  /** 发布时间描述 */
  when: string;
  /** 预估营收增速 */
  rev: number;
  /** 预估净利润增速 */
  profit: number;
  /** Logo 文本（无图标时用） */
  logoText?: string;
}

/** 财报补充 */
export const MOCK_EARNINGS_LIST: MockEarningsItem[] = [
  { code: 'NVDA', name: '英伟达', when: '11-19 盘后发布', rev: 32.4, profit: 48.6, logoText: 'NVDA' },
  { code: 'AAPL', name: '苹果', when: '11-20 盘后发布', rev: 8.2, profit: 14.7, logoText: 'AAPL' },
  { code: 'TSLA', name: '特斯拉', when: '11-21 盘后发布', rev: 12.6, profit: 21.3, logoText: 'TSLA' },
  { code: 'AMZN', name: '亚马逊', when: '11-23 盘后发布', rev: 11.4, profit: 18.9, logoText: 'AMZN' },
  { code: 'META', name: 'Meta', when: '11-24 盘后发布', rev: 15.8, profit: 22.4, logoText: 'META' },
  { code: 'ORCL', name: '甲骨文', when: '11-25 盘后发布', rev: 9.6, profit: 16.2, logoText: 'ORCL' },
];

/* ------------------------------------------------------------------ *
 * 7x24 快讯（补充）
 * ------------------------------------------------------------------ */

export interface MockFlashItem {
  tm: string;
  m: '港股' | '美股';
  imp?: number;
  h: string;
  p: string;
  rel?: string[];
}

/** 快讯补充 */
export const MOCK_FLASH_ITEMS: MockFlashItem[] = [
  {
    tm: '09:12',
    m: '港股',
    imp: 1,
    h: '恒生科技指数期货涨超 1%，恒生指数高开 0.6%',
    p: '恒生科技指数期货涨超 1%，恒生指数高开 0.6%，科技板块领涨，腾讯控股、阿里巴巴-W 盘前涨幅居前。',
    rel: ['HK 恒生科技指数', 'HK 腾讯控股'],
  },
  {
    tm: '09:08',
    m: '美股',
    imp: 1,
    h: '英伟达盘前涨逾 0.8%，公司称新一代产品需求超预期',
    p: '英伟达盘前涨逾 0.8%，公司称新一代数据中心产品需求超出内部预期，供应链相关个股同步走高。',
    rel: ['US 英伟达', 'US 博通'],
  },
  {
    tm: '08:56',
    m: '港股',
    h: '港交所公布下一季度业绩预约披露时间表',
    p: '港交所公布下一季度季度业绩预约披露时间表，其中腾讯控股、阿里巴巴-W 均列入首周披露名单。',
    rel: ['HK 香港交易所'],
  },
  {
    tm: '08:42',
    m: '美股',
    h: '苹果盘前涨 0.4%，供应链传新一代 iPhone 备货量超预期',
    p: '苹果盘前涨 0.4%，市场调研机构称上游供应链新一代 iPhone 备货量超预期，旺季备货或持续至明年一季度。',
    rel: ['US 苹果'],
  },
  {
    tm: '08:30',
    m: '港股',
    h: '南向资金连续 5 日净流入，本周累计超 180 亿港元',
    p: '南向资金连续 5 个交易日净流入，本周累计净流入超 180 亿港元，其中科技股获加仓居首。',
    rel: ['HK 腾讯控股', 'HK 阿里巴巴-W'],
  },
];

/* ------------------------------------------------------------------ *
 * 入金通道（补充）
 * ------------------------------------------------------------------ */

export interface MockDepositChannel {
  id: string;
  label: string;
  bank: string;
  accountName: string;
  /** 账号前缀 */
  accountPrefix: string;
  swift: string;
  /** 到账时间说明 */
  arrival: string;
}

/** 入金通道补充 */
export const MOCK_DEPOSIT_CHANNELS: MockDepositChannel[] = [
  { id: 'ch5', label: '通道五', bank: '招商永隆', accountName: 'Huasheng Securities Ltd.', accountPrefix: '012-982-1', swift: 'CMBCHKHH', arrival: '工作日约 1~2 小时' },
  { id: 'ch6', label: '通道六', bank: '星展银行', accountName: 'Huasheng Securities Ltd.', accountPrefix: '004-375-2', swift: 'DBSSHKHH', arrival: '工作日约 1~2 小时' },
  { id: 'ch7', label: '通道七', bank: '南洋商业银行', accountName: 'Huasheng Securities Ltd.', accountPrefix: '012-641-3', swift: 'NCBKHKHH', arrival: '工作日约 1~2 小时' },
];

/* ------------------------------------------------------------------ *
 * 帮助中心 / 在线客服（补充）
 * ------------------------------------------------------------------ */

export interface MockFaqEntry {
  q: string;
  a: string;
}

/** 常见问题补充 */
export const MOCK_FAQ_ENTRIES: MockFaqEntry[] = [
  { q: '港股美股开通需要满足什么条件？', a: '需年满 18 周岁、完成风险测评并通过审核，实名认证通过后即可开通。' },
  { q: '融资融券的维持担保比例是多少？', a: '预警线 150%、维持担保比例 130%，低于平仓线将触发强制平仓。' },
  { q: '模拟交易会收取费用吗？', a: '模拟交易不产生真实委托，不收取任何费用，仅用于演示下单流程。' },
  { q: '资金提取到账需要多久？', a: '普通提款 T+1 到账，节假日顺延；USDT 提款一般 10-30 分钟到账。' },
  { q: '如何修改交易密码？', a: '在「我的-设置-登录密码」中，通过短信验证码验证后即可重置。' },
  { q: '行情数据多久刷新一次？', a: '盘中每 3 秒刷新一次实时行情，指数与个股报价同步更新。' },
];

/**
 * 客服知识库补充
 *
 * ⚠️ `key` 与原型 `KB` 的键**刻意不重复**（原型有 开户/入金/时间/手续费/密码/新股），
 *    否则 `botReply()` 的「首个命中」逻辑会被改变。
 */
export const MOCK_CUSTOMER_KB: { key: string; reply: string }[] = [
  { key: '出金', reply: '出金提交后一般 T+1 到账，可在「我的 → 资金提取」中查看审核进度。' },
  { key: '交易', reply: '点击个股详情页底部「买入 / 卖出」进入下单面板，可切换限价单与市价单。' },
  { key: '两融', reply: '融资融券可在「交易大厅 → 融资融券」查看标的、融资比例与融券余量。' },
  { key: '行情', reply: '盘中每 3 秒刷新一次实时行情，指数与个股报价同步更新。' },
  { key: '持仓', reply: '在「我的 → 我的资产」可查看持仓、成本价、盈亏与持仓占比。' },
];

/* ------------------------------------------------------------------ *
 * 我的订单 / 当日订单（补充）—— 用户需求 6
 * ------------------------------------------------------------------ */

export interface MockOrderItem {
  id: string;
  code: string;
  name: string;
  market: 'CN' | 'HK' | 'US';
  side: 'buy' | 'sell';
  type: 'limit' | 'market';
  price: number;
  qty: number;
  amount: number;
  /** 状态：reviewing 待审核 / pending 待成交 / filled 已成交 / cancelled 已撤单 */
  status: 'reviewing' | 'pending' | 'filled' | 'cancelled';
  /** 距今的分钟数（用于生成时间戳） */
  minutesAgo: number;
}

/**
 * 订单补充数据（Mock）
 *
 * ⚠️ 只在 mock 开启时并入，用于让「我的订单」与资产页「当日订单」有内容可比对。
 */
export const MOCK_ORDERS: MockOrderItem[] = [
  { id: 'MO1', code: '600519', name: '贵州茅台', market: 'CN', side: 'buy', type: 'limit', price: 1458.37, qty: 10, amount: 14583.7, status: 'filled', minutesAgo: 3 },
  { id: 'MO2', code: '300750', name: '宁德时代', market: 'CN', side: 'buy', type: 'limit', price: 388.61, qty: 100, amount: 38861, status: 'pending', minutesAgo: 12 },
  { id: 'MO3', code: '00700', name: '腾讯控股', market: 'HK', side: 'sell', type: 'limit', price: 612.19, qty: 200, amount: 122438, status: 'filled', minutesAgo: 26 },
  { id: 'MO4', code: '01810', name: '小米集团-W', market: 'HK', side: 'buy', type: 'market', price: 52.33, qty: 2000, amount: 104660, status: 'filled', minutesAgo: 41 },
  { id: 'MO5', code: 'NVDA', name: '英伟达', market: 'US', side: 'buy', type: 'limit', price: 186.26, qty: 50, amount: 9313, status: 'reviewing', minutesAgo: 55 },
  { id: 'MO6', code: 'TSLA', name: '特斯拉', market: 'US', side: 'sell', type: 'market', price: 448.98, qty: 20, amount: 8979.6, status: 'cancelled', minutesAgo: 78 },
  { id: 'MO7', code: '601899', name: '紫金矿业', market: 'CN', side: 'buy', type: 'limit', price: 21.36, qty: 3000, amount: 64080, status: 'filled', minutesAgo: 95 },
  { id: 'MO8', code: '03690', name: '美团-W', market: 'HK', side: 'buy', type: 'limit', price: 102.88, qty: 100, amount: 10288, status: 'pending', minutesAgo: 112 },
  /**
   * ⚠️ 用户需求 4：「待审核」分页要有 mock 数据
   * —— 原型 `addOrder` 的初始状态就是「待审核」（风控审核中，2.5s 后转「已报」）。
   * 这里补 4 笔「待审核」单，覆盖 A股 / 港股 / 美股三个市场。
   */
  { id: 'MO9', code: '600036', name: '招商银行', market: 'CN', side: 'buy', type: 'market', price: 36.72, qty: 2000, amount: 73440, status: 'reviewing', minutesAgo: 8 },
  { id: 'MO10', code: '09988', name: '阿里巴巴-W', market: 'HK', side: 'buy', type: 'market', price: 163.25, qty: 300, amount: 48975, status: 'reviewing', minutesAgo: 19 },
  { id: 'MO11', code: 'AAPL', name: '苹果', market: 'US', side: 'buy', type: 'market', price: 258.12, qty: 30, amount: 7743.6, status: 'reviewing', minutesAgo: 33 },
  { id: 'MO12', code: '000858', name: '五粮液', market: 'CN', side: 'sell', type: 'limit', price: 142.66, qty: 100, amount: 14266, status: 'reviewing', minutesAgo: 47 },
];

/* ------------------------------------------------------------------ *
 * 提现订单（Mock）—— 用户需求 4
 *
 * 三个状态：**已取消 / 待审核 / 已到账**
 * ------------------------------------------------------------------ */

export interface MockWithdrawItem {
  id: string;
  currency: 'CNY' | 'HKD' | 'USD' | 'USDT';
  amount: number;
  fee: number;
  method: 'bank' | 'usdt';
  network?: 'TRC20' | 'ERC20';
  status: 'cancelled' | 'reviewing' | 'arrived';
  minutesAgo: number;
  /** 到账耗时（分钟）—— 已到账时用于显示「到账时间」（用户需求 2） */
  arrivedAfterMinutes?: number;
}

export const MOCK_WITHDRAW_ORDERS: MockWithdrawItem[] = [
  { id: 'MW1', currency: 'HKD', amount: 5000, fee: 0, method: 'bank', status: 'arrived', minutesAgo: 35, arrivedAfterMinutes: 12 },
  { id: 'MW2', currency: 'CNY', amount: 10000, fee: 0, method: 'bank', status: 'reviewing', minutesAgo: 12 },
  { id: 'MW3', currency: 'USDT', amount: 200, fee: 1, method: 'usdt', network: 'TRC20', status: 'arrived', minutesAgo: 260, arrivedAfterMinutes: 18 },
  { id: 'MW4', currency: 'USD', amount: 1500, fee: 0, method: 'bank', status: 'cancelled', minutesAgo: 480 },
];

/* ------------------------------------------------------------------ *
 * 充值订单（Mock）—— 用户需求 1
 *
 * 状态：**审核中 / 已到账**
 * ------------------------------------------------------------------ */

export interface MockDepositItem {
  id: string;
  currency: 'CNY' | 'HKD' | 'USD' | 'USDT';
  amount: number;
  fee: number;
  /** 充值方式：银行通道 / 链上网络 */
  method: 'bank' | 'usdt';
  network?: 'TRC20' | 'ERC20';
  status: 'reviewing' | 'arrived';
  minutesAgo: number;
  /** 到账耗时（分钟）—— 用于显示「到账时间」 */
  arrivedAfterMinutes?: number;
}

export const MOCK_DEPOSIT_ORDERS: MockDepositItem[] = [
  { id: 'MD1', currency: 'HKD', amount: 10000, fee: 0, method: 'bank', status: 'arrived', minutesAgo: 45, arrivedAfterMinutes: 25 },
  { id: 'MD2', currency: 'USDT', amount: 500, fee: 0, method: 'usdt', network: 'TRC20', status: 'arrived', minutesAgo: 180, arrivedAfterMinutes: 9 },
  { id: 'MD3', currency: 'USD', amount: 3000, fee: 0, method: 'bank', status: 'reviewing', minutesAgo: 15 },
  { id: 'MD4', currency: 'CNY', amount: 20000, fee: 0, method: 'bank', status: 'arrived', minutesAgo: 300, arrivedAfterMinutes: 40 },
];
