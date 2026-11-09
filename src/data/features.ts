/**
 * 原型中「功能页」级演示数据
 *
 * 迁移自原型 `index.html` 中的：
 *   const WR / WRU   轮证中心
 *   const SECTORS    行业板块
 *   const ERN        财报日历
 *   const RK         榜单
 *   const OTC_L      OTC 市场
 *   const CC_PART    数仓分析（CCASS 参与者）
 *   const OPT        期权榜单
 */

import { rng } from '../utils/rng';
import { SECTOR_MEMBERS, SECTOR_QUOTES } from './sectorStocks';

/* ------------------------------------------------------------------ *
 * 轮证中心
 * ------------------------------------------------------------------ */

/** 轮证类型（对应原型 `wrSeg`） */
export const WR_TYPES = ['牛证', '熊证', '认购证', '认沽证'] as const;
export type WrType = (typeof WR_TYPES)[number];

/** 轮证标的（对应原型 `WRU`） */
export const WR_UNDERLYINGS: { label: string; code: string }[] = [
  { label: '恒生指数', code: 'HSI' },
  { label: '腾讯控股', code: '00700' },
  { label: '美团-W', code: '03690' },
  { label: '阿里巴巴-W', code: '09988' },
  { label: '小米集团-W', code: '01810' },
];

/** 发行商（对应原型 `['摩通','法兴','瑞银','中银','汇丰','高盛','麦银','国君']`） */
export const WR_ISSUERS = ['摩通', '法兴', '瑞银', '中银', '汇丰', '高盛', '麦银', '国君'];

export interface WrItem {
  /** 名称 */
  name: string;
  /** 代码 */
  code: string;
  /** 现价 */
  price: number;
  /** 涨跌幅 */
  changePct: number;
  /** 杠杆倍数 */
  leverage: string;
  /** 收回价 / 行使价 */
  strike: number;
  /** 到期日 */
  expiry: string;
}

/**
 * 生成轮证列表 —— 与原型 `wrTab(t)` 的数据生成逻辑**逐行对应**。
 *
 * 原型（`index.html` L1800 附近）：
 * ```js
 * const r = rng(t + WR.u), b = Q[WR.u].p, bull = /牛|购/.test(t), cb = /牛|熊/.test(t);
 * ['摩通','法兴','瑞银','中银','汇丰','高盛','麦银','国君'].map((s,j) => {
 *   const n = Q[WR.u].name.slice(0,2) + s + t[0] + String.fromCharCode(65+j),
 *         c = String(60000 + ((r()*9999)|0)),
 *         p = (r()*.3+.02).toFixed(3),
 *         lv = (r()*14+3).toFixed(1) + 'x';
 *   return { c: [
 *     `${n}<small>${c}</small>`,
 *     `<b class="num">${p}</b><small>${pc((r()-.45)*30)}</small>`,
 *     lv,
 *     fx(b*(bull ? 1-r()*.1 : 1+r()*.1), Q[WR.u].d),
 *     `26-${String(((r()*12)|0)+1).padStart(2,'0')}`
 *   ] };
 * })
 * ```
 *
 * ⚠️ **PRNG 调用顺序至关重要**（每个发行商共 6 次）：
 *   1. `code`  ← `r()` #1
 *   2. `price` ← `r()` #2
 *   3. `leverage` ← `r()` #3
 *   4. `changePct` ← `r()` #4（在「现价」单元格里）
 *   5. `strike` ← `r()` #5
 *   6. `expiry` ← `r()` #6
 *
 *   顺序错一个，后面所有值全不一样。
 */
export function buildWrList(type: WrType, underlying: string, basePrice: number): WrItem[] {
  const seed = `${type}${underlying}`;
  const r = rng(seed);
  const bull = /牛|购/.test(type);
  const cb = /牛|熊/.test(type);
  const baseName = UNDERLYING_NAME[underlying] ?? underlying;

  return WR_ISSUERS.map((issuer, j) => {
    const name = `${baseName.slice(0, 2)}${issuer}${type[0]}${String.fromCharCode(65 + j)}`;
    const code = String(60000 + ((r() * 9999) | 0));
    const price = Number((r() * 0.3 + 0.02).toFixed(3));
    const leverage = `${(r() * 14 + 3).toFixed(1)}x`;
    const changePct = (r() - 0.45) * 30;
    const strike = basePrice * (bull ? 1 - r() * 0.1 : 1 + r() * 0.1);
    const expiry = `26-${String(((r() * 12) | 0) + 1).padStart(2, '0')}`;
    return {
      name,
      code,
      price,
      changePct,
      leverage,
      strike,
      expiry,
      strikeLabel: cb ? '收回价' : '行使价',
    };
  });
}

/** 标的名称映射（取前两字，与原型 `Q[WR.u].name.slice(0,2)` 一致） */
const UNDERLYING_NAME: Record<string, string> = {
  HSI: '恒生指数',
  '00700': '腾讯控股',
  '03690': '美团-W',
  '09988': '阿里巴巴-W',
  '01810': '小米集团-W',
};

/* ------------------------------------------------------------------ *
 * 行业板块（对应原型 `SECTORS`）
 * ------------------------------------------------------------------ */

export interface SectorDef {
  name: string;
  change: number;
  leader: string;
}

export const SECTOR_DEFS: SectorDef[] = [
  { name: '自动化设备', change: 7.82, leader: '奥普特' },
  { name: '软件开发', change: 6.23, leader: '汇金科技' },
  { name: '电机II', change: 6.2, leader: '华阳智能' },
  { name: '半导体', change: 4.86, leader: '中芯国际' },
  { name: '消费电子', change: 3.41, leader: '立讯精密' },
  { name: '白酒', change: 1.25, leader: '贵州茅台' },
  { name: '银行', change: -0.42, leader: '招商银行' },
  { name: '煤炭', change: -1.36, leader: '中国神华' },
];

/**
 * 板块详情 —— 对应原型 `openSector(n, v, lead)`。
 *
 * 原型（`index.html` L1834）：
 * ```js
 * function openSector(n,v,lead){
 *   const r=rng(n);
 *   const comp=[{n:lead,c:v>0?20:v*2}]
 *     .concat(['中科','华创','海川','金桥','信达','远望'].map(x=>({n:x+n.slice(0,2),c:v+(r()-.5)*8})));
 *   fpage(n,`<div class="fhero">
 *     <small>板块涨跌幅</small>
 *     <b class="num">${v>0?'+':''}${v.toFixed(2)}%</b>
 *     <div class="frow3 num">
 *       <div><small>上涨家数</small>${(r()*60+40)|0}</div>
 *       <div><small>下跌家数</small>${(r()*10)|0}</div>
 *       <div><small>主力净流入</small>+${(r()*30+5).toFixed(1)}亿</div>
 *     </div></div>
 *   <div class="fcard">${tbl(['成分股','最新价','涨跌幅'],
 *     comp.sort((a,b)=>b.c-a.c).map(x=>({
 *       c:[x.n, `<b class="num">${(r()*80+5).toFixed(2)}</b>`, pc(x.c)],
 *       on:`toast('${x.n} · 个股详情')`
 *     })),'1.6fr 1fr 1fr')}</div>`)
 * }
 * ```
 *
 * ⚠️ **PRNG 调用顺序**（同一个 `r` 贯穿整个页面）：
 *   1. 6 次 —— 6 个成分股的 `c`（涨跌幅）
 *   2. 3 次 —— hero 三格统计（上涨家数 / 下跌家数 / 主力净流入）
 *   3. 7 次 —— 排序后 7 只成分股的最新价
 *
 *   ⚠️ 注意「最新价」是在**排序之后**才取的 → 与排序结果绑定。
 */
export interface SectorDetailData {
  /** 上涨家数 */
  up: number;
  /** 下跌家数 */
  down: number;
  /** 主力净流入文本（如 `+12.3亿`） */
  inflow: string;
  /** 成分股（已按涨跌幅降序） */
  stocks: { code: string; name: string; price: number; change: number }[];
}

/**
 * 构建板块详情数据。
 *
 * ⚠️ **与原型的差异（有意为之）**：
 *   原型 `openSector()` 用 PRNG 造了「中科自动化」这类**虚构股名**，
 *   点击只弹 toast —— 无法进入个股行情页。
 *   本项目改为使用 `src/data/sectorStocks.ts` 中配置的**真实 A 股成分股**，
 *   使「板块 → 个股 → 个股行情页」链路可用。
 *
 * ⚠️ **hero 三格统计仍与原型完全一致**：
 *   原型的 PRNG 调用顺序是「6 次成分股涨跌幅 → 3 次 hero 统计 → 7 次价格」，
 *   故这里必须**先空跑 6 次**再取 hero 的 3 个值，
 *   否则 hero 数值会整体偏移、与原型对不上。
 */
export function buildSectorDetail(sector: SectorDef): SectorDetailData {
  const r = rng(sector.name);

  /**
   * 1. 空跑 6 次 —— 对应原型 6 个虚构成分股的 `c = v + (r()-.5)*8`
   *    （本项目改用真实成分股，其涨跌幅来自行情表，不再取 PRNG）。
   *    ⚠️ 必须保留，否则后面的 hero 三个值会整体偏移。
   */
  for (let i = 0; i < 6; i++) r();

  /* 2. hero 三格统计（与原型逐位一致） */
  const up = (r() * 60 + 40) | 0;
  const down = (r() * 10) | 0;
  const inflow = `+${(r() * 30 + 5).toFixed(1)}亿`;

  /* 3. 真实成分股（按涨跌幅降序） */
  const members = SECTOR_MEMBERS[sector.name] ?? [];
  const stocks = members
    .map((m) => {
      const quote = SECTOR_QUOTES[m.code];
      const price = quote?.p ?? m.p;
      const change = ((price - m.prev) / m.prev) * 100;
      return { code: m.code, name: m.name, price, change };
    })
    .sort((a, b) => b.change - a.change);

  return { up, down, inflow, stocks };
}

/* ------------------------------------------------------------------ *
 * 财报日历（对应原型 `ERN`）
 * ------------------------------------------------------------------ */

export interface EarningsCalItem {
  /** 距今天数（0 = 今天） */
  dayOffset: number;
  name: string;
  /** 关联行情代码（可为空，如科磊无行情） */
  code?: string;
  /** 发布时段 */
  slot: '盘前' | '盘后';
  /** 预估 EPS */
  eps: string;
  /** 预估营收增速（文本） */
  rev: string;
}

export const EARNINGS_CAL: EarningsCalItem[] = [
  { dayOffset: 0, name: '谷歌A', code: 'GOOGL', slot: '盘后', eps: '2.31', rev: '+24.92%' },
  { dayOffset: 0, name: '微软', code: 'MSFT', slot: '盘后', eps: '3.68', rev: '+16.80%' },
  { dayOffset: 0, name: '科磊', slot: '盘后', eps: '8.52', rev: '+25.81%' },
  { dayOffset: 1, name: '苹果', code: 'AAPL', slot: '盘后', eps: '1.76', rev: '+7.42%' },
  { dayOffset: 1, name: '腾讯控股', code: '00700', slot: '盘后', eps: '6.12', rev: '+12.60%' },
  { dayOffset: 2, name: '特斯拉', code: 'TSLA', slot: '盘后', eps: '0.56', rev: '+3.15%' },
  { dayOffset: 2, name: '贵州茅台', code: '600519', slot: '盘前', eps: '19.82', rev: '+9.20%' },
  { dayOffset: 3, name: '英伟达', code: 'NVDA', slot: '盘后', eps: '1.25', rev: '+52.30%' },
  { dayOffset: 4, name: '阿里巴巴-W', code: '09988', slot: '盘前', eps: '2.10', rev: '+6.80%' },
  { dayOffset: 5, name: '美团-W', code: '03690', slot: '盘后', eps: '1.05', rev: '+18.40%' },
  { dayOffset: 6, name: '小米集团-W', code: '01810', slot: '盘后', eps: '0.28', rev: '+22.10%' },
];

/* ------------------------------------------------------------------ *
 * 榜单（对应原型 `RK`）
 * ------------------------------------------------------------------ */

export const RANK_TYPES = ['涨幅榜', '跌幅榜', '成交额榜', '换手率榜'] as const;
export type RankType = (typeof RANK_TYPES)[number];

export const RANK_MARKETS = ['全部', 'A股', '港股', '美股'] as const;
export type RankMarket = (typeof RANK_MARKETS)[number];

/* ------------------------------------------------------------------ *
 * OTC 市场（对应原型 `F.OTC`）
 * ------------------------------------------------------------------ */

export interface OtcItem {
  code: string;
  name: string;
  price: number;
  changePct: number;
}

export const OTC_LIST: OtcItem[] = [
  { code: 'TCEHY', name: '腾讯ADR', price: 78.52, changePct: 1.2 },
  { code: 'BYDDY', name: '比亚迪ADR', price: 28.14, changePct: -0.8 },
  { code: 'NSRGY', name: '雀巢', price: 96.35, changePct: 0.3 },
  { code: 'RHHBY', name: '罗氏', price: 41.2, changePct: -0.5 },
  { code: 'TOYOF', name: '丰田汽车', price: 19.86, changePct: 0.9 },
  { code: 'SFTBY', name: '软银集团', price: 38.7, changePct: 2.6 },
  { code: 'NTDOY', name: '任天堂', price: 21.45, changePct: 1.4 },
  { code: 'LVMUY', name: 'LVMH', price: 128.3, changePct: -1.1 },
];

/* ------------------------------------------------------------------ *
 * 数仓分析 / CCASS（对应原型 `ccTab`）
 * ------------------------------------------------------------------ */

/** CCASS 参与者 */
export const CCASS_PARTICIPANTS = [
  '香港上海汇丰银行',
  '花旗银行',
  '中银国际',
  '摩根大通',
  '渣打银行',
  '高盛(亚洲)',
  '华盛证券',
  '富途证券',
];

export interface CcassHolding {
  name: string;
  /** 持股比例（%） */
  percent: number;
  /** 日变动（%） */
  change: number;
}

export interface CcassSummary {
  /** CCASS 持股比例（%） */
  holding: number;
  /** 前十集中度（%） */
  concentration: number;
  /** 5 日变动（%） */
  change5d: number;
  /** 参与者数量 */
  participants: number;
}

/**
 * 生成 CCASS 汇总 + 明细 —— 与原型 `ccTab(k)` **逐行对应**。
 *
 * 原型（`index.html` L1810 附近）：
 * ```js
 * function ccTab(k){
 *   seg('ccSeg', STK.filter(s=>Q[s].mkt==='HK').map(s=>[Q[s].name,s]), k, 'ccTab');
 *   const r = rng('cc' + k);
 *   fill('ccSum', `<div class="kv4 num" style="margin:0">
 *     <div><small>CCASS持股</small>${(r()*20+65).toFixed(1)}%</div>
 *     <div><small>前十集中度</small>${(r()*20+45).toFixed(1)}%</div>
 *     <div><small>5日变动</small>${pc((r()-.5)*2)}</div>
 *     <div><small>参与者</small>${(r()*200+300)|0}家</div></div>`);
 *   fill('ccBody', tbl(['参与者','持股比例','日变动'],
 *     ['香港上海汇丰银行','花旗银行','中银国际','摩根大通','渣打银行','高盛(亚洲)','华盛证券','富途证券']
 *       .map(n => ({ n, p: r()*12+.5, c: (r()-.5)*.6 }))
 *       .sort((a,b) => b.p - a.p)
 *       .map(x => ({ c: [x.n, `<b class="num">${x.p.toFixed(2)}%</b>`, pc(x.c)] })),
 *     '1.8fr 1fr 1fr'));
 * }
 * ```
 *
 * ⚠️ **PRNG 调用顺序**：
 *   1. 4 次 —— 汇总四格（持股 / 集中度 / 5日变动 / 参与者）
 *   2. 16 次 —— 8 个参与者各取 2 次（`p` 然后 `c`）
 *   3. 排序（按 `p` 降序）
 */
export function buildCcass(code: string): { summary: CcassSummary; list: CcassHolding[] } {
  const r = rng(`cc${code}`);
  const summary: CcassSummary = {
    holding: Number((r() * 20 + 65).toFixed(1)),
    concentration: Number((r() * 20 + 45).toFixed(1)),
    change5d: (r() - 0.5) * 2,
    participants: (r() * 200 + 300) | 0,
  };
  const list = CCASS_PARTICIPANTS.map((n) => ({
    name: n,
    percent: r() * 12 + 0.5,
    change: (r() - 0.5) * 0.6,
  }))
    .sort((a, b) => b.percent - a.percent)
    .map((x) => ({ name: x.name, percent: Number(x.percent.toFixed(2)), change: x.change }));
  return { summary, list };
}

/* ------------------------------------------------------------------ *
 * 港股 ADR（对应原型 `F.港股ADR`）
 * ------------------------------------------------------------------ */

/** USD → HKD 汇率 */
export const ADR_RATE = 7.78;

/**
 * 港股 ADR 换算价 —— 与原型 `F.港股ADR` **逐行对应**。
 *
 * 原型：
 * ```js
 * F.港股ADR=()=>{
 *   const r = rng('adr');
 *   fpage('港股 ADR', `<div class="fnote">...</div><div class="fcard">${
 *     tbl(['股票','港股价','ADR换算价','溢价'],
 *       STK.filter(k=>Q[k].mkt==='HK').map(k=>{
 *         const a = Q[k].p * (1 + (r()-.5)*.03);
 *         return { c: [nm(k), pb(k), `<b class="num">${a.toFixed(2)}</b>`, pc((a/Q[k].p-1)*100)] };
 *       }), '1.5fr 1fr 1.1fr .9fr')}</div>`);
 * };
 * ```
 *
 * ⚠️ 每个港股取 1 次随机数 → 溢价率（ADR 换算价的偏离）。
 */
export interface AdrItem {
  code: string;
  /** ADR 换算价 */
  adrPrice: number;
  /** 溢价率（%） */
  premium: number;
  /**
   * ⚠️ **后端接入** —— 港股价（后端 `GET /market/adr` 直接返回）。
   *
   * 静态构建时不填（此时用本地行情表的价）。
   */
  hkPrice?: number;
  /** ⚠️ **后端接入** —— 标的名称（后端返回）。 */
  name?: string;
}

/** 构建港股 ADR 列表（确定性，与原型 `rng('adr')` 一致） */
export function buildAdrList(hkCodes: string[], prices: Record<string, number>): AdrItem[] {
  const r = rng('adr');
  return hkCodes.map((code) => {
    const p = prices[code] ?? 0;
    const a = p * (1 + (r() - 0.5) * 0.03);
    return { code, adrPrice: Number(a.toFixed(2)), premium: (a / p - 1) * 100 };
  });
}

/* ------------------------------------------------------------------ *
 * 榜单（对应原型 `rkTab`）
 * ------------------------------------------------------------------ */

export interface RankItem {
  code: string;
  /** 涨跌幅（%） */
  change: number;
  /** 成交额（亿） */
  amount: number;
  /** 换手率（%） */
  turnover: number;
  /**
   * ⚠️ **后端接入** —— 标的名称（后端 `GET /market/rank` 直接返回）。
   *
   * 静态构建时不填（此时用本地行情表）。
   */
  name?: string;
  /** ⚠️ **后端接入** —— 最新价（后端返回）。 */
  price?: number;
}

/**
 * 构建榜单数据 —— 与原型 `rkTab(t)` **逐行对应**。
 *
 * 原型：
 * ```js
 * function rkTab(t){
 *   ...
 *   const r = rng(t);
 *   const L = STK.filter(k=>!mm||Q[k].mkt===mm).map(k=>({ k, c: chg(k), a: r()*80+2, h: r()*6+.2 }));
 *   const key = { 涨幅榜: x=>-x.c, 跌幅榜: x=>x.c, 成交额榜: x=>-x.a, 换手率榜: x=>-x.h }[t];
 *   L.sort((a,b)=>key(a)-key(b));
 *   ...
 * }
 * ```
 *
 * ⚠️ 每个股票取 2 次随机数（`a` 成交额、`h` 换手率），
 *    顺序为 `c`（真实涨跌幅，不随机）→ `a` → `h`。
 */
export function buildRankList(
  type: RankType,
  codes: string[],
  changeOf: (code: string) => number,
): RankItem[] {
  const r = rng(type);
  const L = codes.map((k) => ({
    code: k,
    change: changeOf(k),
    amount: r() * 80 + 2,
    turnover: r() * 6 + 0.2,
  }));
  const key: Record<RankType, (x: RankItem) => number> = {
    涨幅榜: (x) => -x.change,
    跌幅榜: (x) => x.change,
    成交额榜: (x) => -x.amount,
    换手率榜: (x) => -x.turnover,
  };
  return L.sort((a, b) => key[type](a) - key[type](b));
}

/* ------------------------------------------------------------------ *
 * 盘前盘后榜（对应原型 `ppTab`）
 * ------------------------------------------------------------------ */

export interface PrePostRow {
  code: string;
  /** 盘前 / 盘后涨跌幅（%） */
  change: number;
  /** 盘前 / 盘后价 */
  price: number;
  /**
   * ⚠️ **后端接入** —— 标的名称（后端 `GET /market/pre-post` 直接返回）。
   */
  name?: string;
  /** ⚠️ **后端接入** —— 收盘价（后端返回）。 */
  closePrice?: number;
}

/**
 * 构建盘前盘后榜 —— 与原型 `ppTab(t)` **逐行对应**。
 *
 * 原型：
 * ```js
 * function ppTab(t){
 *   seg('ppSeg',['盘前','盘后'],t,'ppTab');
 *   const r = rng(t);
 *   fill('ppBody', tbl(['股票',t+'价','涨跌幅','收盘价'],
 *     STK.filter(k=>Q[k].mkt==='US')
 *       .map(k=>({ k, c: (r()-.4)*8 }))
 *       .sort((a,b)=>b.c-a.c)
 *       .map(x=>({ c:[nm(x.k), `<b class="num">${fx(Q[x.k].p*(1+x.c/100))}</b>`, pc(x.c), pTxt(x.k)] })),
 *     '1.5fr 1fr 1fr 1fr'));
 * }
 * ```
 *
 * ⚠️ 种子是 `t`（'盘前' / '盘后'），不是固定值。
 */
export function buildPrePost(
  t: '盘前' | '盘后',
  usCodes: string[],
  prices: Record<string, number>,
): PrePostRow[] {
  const r = rng(t);
  return usCodes
    .map((k) => ({ code: k, change: (r() - 0.4) * 8 }))
    .sort((a, b) => b.change - a.change)
    .map((x) => ({
      code: x.code,
      change: x.change,
      price: (prices[x.code] ?? 0) * (1 + x.change / 100),
    }));
}

/* ------------------------------------------------------------------ *
 * 期权榜单（对应原型 `opTab`）
 * ------------------------------------------------------------------ */

export const OPTION_SORTS = ['成交量', '未平仓量', '隐含波动率'] as const;
export type OptionSort = (typeof OPTION_SORTS)[number];

export interface OptionItem {
  /** 合约名 */
  name: string;
  /** 是否看涨 */
  call: boolean;
  /** 价格 */
  price: number;
  /** 涨跌幅 */
  changePct: number;
  /** 成交量（万） */
  volume: number;
  /** 隐含波动率（%） */
  iv: number;
  /** ⚠️ **后端接入** —— 未平仓量（后端 `GET /market/options` 返回）。 */
  openInterest?: number;
}

export const OPTION_UNDERLYINGS = ['NVDA', 'TSLA', 'AAPL', 'MSFT', 'GOOGL'];

/**
 * 构建期权合约列表 —— 与原型 `opTab(t)` **逐行对应**。
 *
 * 原型（L1827-1829）：
 * ```js
 * const r=rng('op'+t),L=[];
 * ['NVDA','TSLA','AAPL','MSFT','GOOGL'].forEach(k=>[1,-1].forEach(s=>{
 *   const st=Math.round(Q[k].p*(1+s*r()*.08)/5)*5;
 *   L.push({nm:`${k} 251031 ${st}${s>0?'C':'P'}`,cp:s>0,
 *           px:r()*12+.5,c:(r()-.5)*80,v:r()*30+1,iv:r()*60+25});
 * }));
 * const key={成交量:x=>-x.v,未平仓量:x=>-x.v,隐含波动率:x=>-x.iv}[t];
 * L.sort((a,b)=>key(a)-key(b));
 * ```
 *
 * ⚠️ **PRNG 调用顺序**（每标的 × 2 方向，共 5 次一组）：
 *   1. `strike` —— `r()*.08`
 *   2. `price` —— `r()*12+.5`
 *   3. `changePct` —— `(r()-.5)*80`
 *   4. `volume` —— `r()*30+1`
 *   5. `iv` —— `r()*60+25`
 *
 * ⚠️ **排序键**：`未平仓量` 用 `-x.v`（**不是** `-x.v*1.6`）；
 *    `*1.6` 只出现在**显示值**里 —— 排序与显示是两套逻辑。
 */
export function buildOptionList(
  t: OptionSort,
  prices: Record<string, number>,
): OptionItem[] {
  const r = rng(`op${t}`);
  const L: OptionItem[] = [];
  for (const k of OPTION_UNDERLYINGS) {
    const p = prices[k] ?? 0;
    for (const s of [1, -1]) {
      const strike = Math.round((p * (1 + s * r() * 0.08)) / 5) * 5;
      L.push({
        name: `${k} 251031 ${strike}${s > 0 ? 'C' : 'P'}`,
        call: s > 0,
        price: r() * 12 + 0.5,
        changePct: (r() - 0.5) * 80,
        volume: r() * 30 + 1,
        iv: r() * 60 + 25,
      });
    }
  }
  const key: Record<OptionSort, (x: OptionItem) => number> = {
    成交量: (x) => -x.volume,
    未平仓量: (x) => -x.volume,
    隐含波动率: (x) => -x.iv,
  };
  return L.sort((a, b) => key[t](a) - key[t](b));
}

/* ------------------------------------------------------------------ *
 * 伪随机数（与原型 `rng(seed)` 完全一致的算法）
 * ------------------------------------------------------------------ */

/**
 * 原型 `rng(seed)`：线性同余伪随机数生成器。
 * @returns 返回 [0,1) 区间的随机数函数
 */
export function mulberry(seed: string): () => number {
  return rng(seed);
}
