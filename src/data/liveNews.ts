/**
 * 7×24 实时快讯数据 —— 对应原型 `index.html` 的 `LIVE_POOL` / `livePush()`
 *
 * 原型逻辑：
 *   const LIVE_POOL=[...]                       // 快讯池
 *   const MT_C={港股:'#E5484D',美股:'#3E7BF2',A股:'#F0912C',宏观:'#8C95A8'};
 *   (function initLive(){ ...初始 10 条，间隔 (i*7+rand*5) 分钟 ... })();
 *   function livePush(){ const it={...LIVE_POOL[liveIdx++%LIVE_POOL.length],ts:Date.now()};
 *     LIVE.unshift(it); if(LIVE.length>60)LIVE.pop(); }
 *   setInterval(livePush,8000);
 */
import { withMock } from '../utils/mock';
import { MOCK_FLASH_ITEMS } from './mockData';

export interface LiveItem {
  /** 市场标签 */
  m: '港股' | '美股' | 'A股' | '宏观';
  /** 是否重要 */
  imp?: number;
  /** 正文 */
  t: string;
  /** 关联标的 */
  rel?: string[];
  /** 时间戳 */
  ts: number;
}

/** 市场标签配色 */
export const MT_COLOR: Record<LiveItem['m'], string> = {
  港股: '#E5484D',
  美股: '#3E7BF2',
  A股: '#F0912C',
  宏观: '#8C95A8',
};

/** 快讯池 */
export const LIVE_POOL: Omit<LiveItem, 'ts'>[] = [
  {
    m: '港股',
    imp: 1,
    t: '恒生指数高开0.52%，恒生科技指数涨0.86%，科网股普遍走强，腾讯控股涨超1%。',
    rel: ['HK 恒生指数', 'HK 腾讯控股'],
  },
  {
    m: '美股',
    t: '美股期货小幅走高，纳指期货涨0.21%，标普500期货涨0.15%。',
    rel: ['US 纳斯达克指数'],
  },
  {
    m: 'A股',
    imp: 1,
    t: '沪指开盘涨0.31%报3701.86点，深成指涨0.48%，创业板指涨0.62%；算力、机器人板块领涨。',
    rel: ['SH 上证指数', 'SZ 创业板指'],
  },
  { m: '宏观', t: '日本9月核心CPI同比上涨2.9%，符合市场预期。' },
  {
    m: '港股',
    t: '小米集团-W涨超3%，公司宣布新一代旗舰机型全球首销量创新高。',
    rel: ['HK 小米集团-W'],
  },
  {
    m: '美股',
    t: '英伟达盘前涨1.2%，消息称其新一代AI芯片订单已排至明年三季度。',
    rel: ['US 英伟达'],
  },
  {
    m: '宏观',
    imp: 1,
    t: '在岸人民币兑美元开盘报7.1025，较上一交易日夜盘收盘涨62个基点。',
  },
  {
    m: 'A股',
    t: '北向资金早盘净买入超25亿元，贵州茅台、宁德时代获加仓。',
    rel: ['SH 贵州茅台', 'SZ 宁德时代'],
  },
  {
    m: '港股',
    t: '南向资金早盘净买入港股18.6亿港元，美团-W获净买入居前。',
    rel: ['HK 美团-W'],
  },
  { m: '宏观', t: '国际金价短线拉升，现货黄金涨0.6%报4128美元/盎司。' },
  {
    m: '美股',
    imp: 1,
    t: '特斯拉宣布将于下周举办投资者日，市场关注其自动驾驶与机器人业务进展。',
    rel: ['US 特斯拉'],
  },
  {
    m: 'A股',
    t: '科创50指数涨超1%，半导体设备板块持续活跃。',
    rel: ['SH 科创50'],
  },
  {
    m: '港股',
    t: '泡泡玛特涨超4%，股价再创历史新高，年内累计涨幅超150%。',
    rel: ['HK 泡泡玛特'],
  },
  { m: '宏观', t: '欧洲斯托克50指数期货涨0.3%，德国DAX指数期货涨0.25%。' },
];

/** 快讯筛选标签 */
export const LIVE_FILTERS = ['全部', '重要', 'A股', '港股', '美股', '宏观'] as const;

export type LiveFilter = (typeof LIVE_FILTERS)[number];

/** 筛选匹配 */
export function liveMatch(item: LiveItem, filter: LiveFilter): boolean {
  if (filter === '全部') return true;
  if (filter === '重要') return !!item.imp;
  return item.m === filter;
}

/** 初始化：生成 10 条历史快讯（间隔 7~12 分钟） */
export function initLiveItems(): LiveItem[] {
  const now = Date.now();
  const out: LiveItem[] = [];
  for (let i = 0; i < 10; i += 1) {
    const src = LIVE_POOL[i % LIVE_POOL.length];
    out.push({ ...src, ts: now - (i * 7 + Math.random() * 5) * 60 * 1000 });
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * 快讯（Flash）频道 —— 原型 `FLASH`
 * ------------------------------------------------------------------ */

export interface FlashItem {
  tm: string;
  m: '港股' | '美股';
  imp?: number;
  h: string;
  p: string;
  rel?: string[];
}

export const FLASH_ITEMS: FlashItem[] = withMock(MOCK_FLASH_ITEMS, [
  {
    tm: '08:39',
    m: '港股',
    imp: 1,
    h: '中信证券：预计2027年证券行业股息率有望比肩传统红利板块',
    p: '【中信证券：预计2027年证券行业股息率有望比肩传统红利板块】10月26日讯，中信证券研报称，价值端，在基本面改善、估值承压、分红比例稳定的环境下，证券行业首次具备以股息红利为支撑的价值投资属性，预计2027年股息率有望比肩传统红利板块，并在ROA下限提升，杠杆率稳步扩容趋势下持续强化红利属性。成长端，一流投行建设前程远大，建议聚焦价投潜力已充分展现的高成长证券公司。',
    rel: ['HK 中信证券 --%', 'HK 博时央企红利-R --%'],
  },
  {
    tm: '08:24',
    m: '美股',
    h: '中信证券：物理AI迎来重大拐点 机器人控制进入新阶段',
    p: '【中信证券：物理AI迎来重大拐点】10月26日讯，中信证券研报称，通用大模型正在从机器人的高层任务规划，进一步向动作生成和执行控制渗透，物理AI产业化进程有望显著提速，建议关注核心零部件及整机龙头。',
    rel: ['US 英伟达 --%', 'US 特斯拉 --%'],
  },
  {
    tm: '08:10',
    m: '港股',
    h: '恒指夜期收涨0.02%，较现货升水16点',
    p: '恒指夜期收报23110点，涨4点，较现货升水16点；恒生科技指数夜期涨0.3%。',
    rel: ['HK 恒指当月期货'],
  },
  {
    tm: '07:52',
    m: '美股',
    imp: 1,
    h: '美联储官员：通胀回落路径仍存不确定性，年内或再降息一次',
    p: '美联储理事周末表示，近期就业市场有所降温，通胀整体回落，但关税对商品价格的传导仍需观察，年内或再降息一次是合理预期。',
    rel: ['US 标普500 --%'],
  },
]);

/** 快讯筛选标签 */
export const FLASH_FILTERS = ['所有', '港股', '美股'] as const;

export type FlashFilter = (typeof FLASH_FILTERS)[number];
