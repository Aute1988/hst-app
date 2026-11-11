/**
 * 行情接口
 *
 * ⚠️ **代码格式**：后端返回**带前缀**代码（`sh600519`），
 * 本模块统一转成前端**纯代码**（`600519`）后再返回。
 */
import { get } from './client';
import { exchToFront, guessExch, toBack, toFront, rememberCode } from './codeAdapter';
import type {
  ApiAdr,
  ApiBlockTrade,
  ApiCcass,
  ApiConstituent,
  ApiDistribution,
  ApiFundFlow,
  ApiFundFlowRank,
  ApiIndex,
  ApiKlineResult,
  ApiOption,
  ApiOrderBookResult,
  ApiOtc,
  ApiPrePost,
  ApiQuote,
  ApiRankItem,
  ApiSearchItem,
  ApiSector,
  ApiSectorDetail,
  ApiWarrant,
} from './types';
import type { Quote } from '../types/market';

/* ------------------------------------------------------------------ *
 * 内部：把后端 quote 转成前端 `Quote`
 * ------------------------------------------------------------------ */
function toQuote(q: ApiQuote): Quote {
  const front = toFront(q.code);
  rememberCode(q.code, front);
  return {
    code: front,
    name: q.name,
    mkt: q.mkt,
    exch: exchToFront(q.exch) ?? guessExch(q.code, q.mkt),
    p: q.p,
    prev: q.prev,
    d: q.d,
    idx: q.idx,
    live: q.live,
    open: q.open,
    high: q.high,
    low: q.low,
    volume: q.volume,
    amount: q.amount,
    marketCap: q.marketCap,
    mktCap: q.mktCap,
    pe: q.pe,
    turnover: q.turnover,
    sector: q.sector || undefined,
    weight: q.weight || undefined,
  };
}

/* ------------------------------------------------------------------ *
 * 3.1 行情快照
 * ------------------------------------------------------------------ */

/**
 * 行情快照。
 *
 * @param market 市场；不传返回全部
 * @param codes 代码数组（前端纯代码，内部转后端格式）
 */
export async function fetchQuotes(
  market?: 'CN' | 'HK' | 'US',
  codes?: string[],
): Promise<Quote[]> {
  const data = await get<{ list: ApiQuote[] }>('/market/quotes', {
    query: {
      market,
      codes: codes?.length ? codes.map((c) => toBack(c)).join(',') : undefined,
    },
  });
  return (data?.list ?? []).map(toQuote);
}

/** 安全版（失败返回空数组） */
export async function safeQuotes(
  market?: 'CN' | 'HK' | 'US',
  codes?: string[],
): Promise<Quote[]> {
  try {
    return await fetchQuotes(market, codes);
  } catch {
    return [];
  }
}

/* ------------------------------------------------------------------ *
 * 3.2 指数列表
 * ------------------------------------------------------------------ */

export interface IndexQuote {
  code: string;
  name: string;
  mkt: 'CN' | 'HK' | 'US';
  p: number;
  prev: number;
  d: number;
}

export async function fetchIndices(): Promise<IndexQuote[]> {
  const data = await get<{ list: ApiIndex[] }>('/market/indices');
  return (data?.list ?? []).map((i) => {
    const front = toFront(i.code);
    rememberCode(i.code, front);
    return { ...i, code: front };
  });
}

/** 安全版 */
export async function safeIndices(): Promise<IndexQuote[]> {
  try {
    return await fetchIndices();
  } catch {
    return [];
  }
}

/* ------------------------------------------------------------------ *
 * 3.3 指数成分股
 * ------------------------------------------------------------------ */

export interface Constituent {
  name: string;
  code: string;
  p: number;
  /** 涨跌幅 % */
  c: number;
  /** 权重 % */
  w: number;
}

export async function fetchConstituents(
  indexCode: string,
): Promise<Constituent[]> {
  const data = await get<{ list: ApiConstituent[] }>(
    `/market/indices/${encodeURIComponent(toBack(indexCode))}/constituents`,
  );
  /**
   * ⚠️ **字段必须做数值兜底**（2026-11-12 用户反馈「APP 端点击指数…多点几次就闪退」）。
   *
   * 后端对**美股指数**（`gb_$ixic` / `gb_$inx`）返回的其实是**指数行情列表**
   * 而不是成分股：`[{code, name, mkt, p, prev, d}]` —— **没有 `c`（涨跌幅）和 `w`（权重）**。
   * ⇒ 页面里 `c.w.toFixed(2)` 会抛
   *   `TypeError: Cannot read properties of undefined (reading 'toFixed')`
   * ⇒ 渲染期崩溃 ⇒ **整个 APP 闪退**。
   *
   * ⇒ 处理策略：
   *   1. 整份数据**都不含 `w` 字段** ⇒ 说明后端返回的是「指数行情」而非成分股
   *      ⇒ 返回空数组，让页��回退到静态 `INDEX_CONSTITUENTS`（语义正确，不展示错的表格）；
   *   2. 否则把缺失的数值字段补成 0，页面侧拿到的永远是合法数字。
   *
   * ⚠️ 另外后端返回的成分股**有大量重复**（实测 `sh000001` 返回 12 条 = 4 只 × 3 遍）
   *    ⇒ 这里按 `code` 去重。
   */
  const raw = data?.list ?? [];
  /** 没有任何一条带 `w`（权重）⇒ 判定为「指数行情」而非成分股 */
  const looksLikeQuotes = raw.every((c) => c?.w === undefined || c?.w === null);
  if (looksLikeQuotes) return [];

  const seen = new Set<string>();
  const out: Constituent[] = [];
  for (const c of raw) {
    if (!c?.code) continue;
    const front = toFront(c.code);
    rememberCode(c.code, front);
    if (seen.has(front)) continue;
    seen.add(front);
    out.push({
      name: c.name ?? front,
      code: front,
      p: toFiniteNum(c.p),
      c: toFiniteNum(c.c),
      w: toFiniteNum(c.w),
    });
  }
  return out;
}

/** 把可能是 `undefined` / `null` / `NaN` 的值转成有限数字（默认 0） */
function toFiniteNum(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

/* ------------------------------------------------------------------ *
 * 3.4 K 线
 * ------------------------------------------------------------------ */

export type KlinePeriod = 'min' | 'day' | 'week' | 'month' | 'fiveDay';

export async function fetchKline(
  code: string,
  period: KlinePeriod = 'day',
  limit?: number,
): Promise<ApiKlineResult> {
  const data = await get<ApiKlineResult>('/market/kline', {
    query: { code: toBack(code), period, limit },
  });
  /**
   * ⚠️ **修正后端返回的「零值 OHLC」**（2026-11-12 实测）。
   *
   * 后端对 **A 股指数**（`sh000001` / `sh000300` / `sz399006` …）返回：
   *   `[{t, o:0, h:0, l:0, c:3655.6556, v:0}]` —— **开/高/低全是 0**。
   * ⇒ 页面按 `h/l` 算纵轴范围时会得到 `mx = mn = 0`，
   *   进而算出 `Y(c) ≈ -687,257` ⇒ SVG 渲染出**68 万像素高**的退化矩形
   *   ⇒ 安卓 `react-native-svg` 处理这种坐标会出问题。
   *
   * ⇒ 在接口层把无效的 `o/h/l` 用 `c` 兜底，保证 K 线数据自洽。
   */
  const list = (data?.list ?? []).map((k) => {
    const c = toFiniteNum(k.c);
    const o = toFiniteNum(k.o);
    const h = toFiniteNum(k.h);
    const l = toFiniteNum(k.l);
    return {
      ...k,
      o: o > 0 ? o : c,
      h: h > 0 ? h : Math.max(o > 0 ? o : c, c),
      l: l > 0 ? l : Math.min(o > 0 ? o : c, c),
      c,
      v: toFiniteNum(k.v),
    };
  });
  return { ...data, list };
}

/* ------------------------------------------------------------------ *
 * 3.5 五档盘口
 * ------------------------------------------------------------------ */

export async function fetchOrderBook(code: string): Promise<ApiOrderBookResult> {
  const data = await get<ApiOrderBookResult>('/market/order-book', {
    query: { code: toBack(code) },
  });
  return { bids: data?.bids ?? [], asks: data?.asks ?? [] };
}

/* ------------------------------------------------------------------ *
 * 3.6 搜索
 * ------------------------------------------------------------------ */

export interface SearchItem {
  code: string;
  name: string;
  mkt: 'CN' | 'HK' | 'US';
  p: number;
  prev: number;
  d: number;
}

export async function fetchSearch(
  keyword: string,
  market?: 'CN' | 'HK' | 'US',
  limit = 20,
): Promise<SearchItem[]> {
  const data = await get<{ list: ApiSearchItem[] }>('/market/search', {
    query: { keyword, market, limit },
  });
  return (data?.list ?? []).map((s) => {
    const front = toFront(s.code);
    rememberCode(s.code, front);
    return { ...s, code: front };
  });
}

/* ------------------------------------------------------------------ *
 * 3.7 涨跌分布
 * ------------------------------------------------------------------ */

export async function fetchDistribution(
  market: 'CN' | 'HK' | 'US',
): Promise<ApiDistribution> {
  return get<ApiDistribution>('/market/distribution', { query: { market } });
}

/* ------------------------------------------------------------------ *
 * 3.8 / 3.9 行业板块
 * ------------------------------------------------------------------ */

export async function fetchSectors(): Promise<ApiSector[]> {
  const data = await get<{ list: ApiSector[] }>('/market/sectors');
  return data?.list ?? [];
}

export async function fetchSectorDetail(
  name: string,
): Promise<ApiSectorDetail> {
  const data = await get<ApiSectorDetail>(
    `/market/sectors/${encodeURIComponent(name)}/detail`,
  );
  return {
    ...data,
    stocks: (data?.stocks ?? []).map((s) => {
      const front = toFront(s.code);
      rememberCode(s.code, front);
      return { ...s, code: front };
    }),
  };
}

/* ------------------------------------------------------------------ *
 * 3.10 排行榜
 * ------------------------------------------------------------------ */

export type RankType = 'gain' | 'loss' | 'amount' | 'turnover';

export async function fetchRank(
  type: RankType = 'gain',
  market: 'all' | 'CN' | 'HK' | 'US' = 'all',
  page = 1,
  pageSize = 20,
): Promise<{ list: ApiRankItem[]; total: number }> {
  const data = await get<{ list: ApiRankItem[]; total: number }>('/market/rank', {
    query: { type, market, page, pageSize },
  });
  return {
    list: (data?.list ?? []).map((r) => ({ ...r, code: toFront(r.code) })),
    total: data?.total ?? 0,
  };
}

/* ------------------------------------------------------------------ *
 * 3.11 / 3.12 资金流向
 * ------------------------------------------------------------------ */

export async function fetchFundFlow(
  market: 'CN' | 'HK' | 'US',
): Promise<ApiFundFlow> {
  return get<ApiFundFlow>('/market/fund-flow', { query: { market } });
}

export async function fetchFundFlowRanking(
  market: 'CN' | 'HK' | 'US',
  type: 'index' | 'stock',
): Promise<ApiFundFlowRank[]> {
  const data = await get<{ list: ApiFundFlowRank[] }>('/market/fund-flow/ranking', {
    query: { market, type },
  });
  return data?.list ?? [];
}

/* ------------------------------------------------------------------ *
 * 3.12 大宗交易
 * ------------------------------------------------------------------ */

export interface BlockTrade {
  code: string;
  name: string;
  buyer: string;
  price: number;
  premium: number;
  amount: number;
  time: number;
}

/**
 * 大宗交易列表。
 *
 * ⚠️ **后端数据有大量重复**（2026-11-12 E2E 实测）：
 *   `GET /market/block-trades?pageSize=20` 返回 36 条 = **6 笔 × 6 遍**
 *   （AAPL / 09988 / 00700 / 601318 / 300750 / 600519 各重复 6 次）。
 *   ⇒ 直接渲染会产生 **30 条「Encountered two children with the same key」**
 *     警告（key 是 `${code}-${buy}`，而 `buy` 为空 ⇒ 完全撞车）。
 *
 * ⇒ 在接口层按 `code|price|amount` **去重**。
 */
export async function fetchBlockTrades(
  market?: 'CN' | 'HK' | 'US',
  page = 1,
  pageSize = 20,
): Promise<{ list: BlockTrade[]; total: number }> {
  const data = await get<{ list: ApiBlockTrade[]; total: number }>(
    '/market/block-trades',
    { query: { market, page, pageSize } },
  );
  const seen = new Set<string>();
  const list: BlockTrade[] = [];
  for (const b of data?.list ?? []) {
    if (!b?.code) continue;
    const front = toFront(b.code);
    rememberCode(b.code, front);
    const key = `${front}|${b.price}|${b.amount}`;
    if (seen.has(key)) continue;
    seen.add(key);
    list.push({ ...b, code: front });
  }
  return { list, total: data?.total ?? list.length };
}

/* ------------------------------------------------------------------ *
 * 3.13 盘前 / 盘后
 * ------------------------------------------------------------------ */

export async function fetchPrePost(
  session: 'pre' | 'post',
): Promise<ApiPrePost> {
  return get<ApiPrePost>('/market/pre-post', { query: { session } });
}

/* ------------------------------------------------------------------ *
 * 3.15 轮证
 * ------------------------------------------------------------------ */

export async function fetchWarrants(
  type: 'bull' | 'bear' | 'call' | 'put',
  underlying?: string,
): Promise<ApiWarrant[]> {
  const data = await get<{ list: ApiWarrant[] }>('/market/warrants', {
    query: { type, underlying },
  });
  return data?.list ?? [];
}

/* ------------------------------------------------------------------ *
 * 3.16 ADR
 * ------------------------------------------------------------------ */

export async function fetchAdr(): Promise<ApiAdr> {
  return get<ApiAdr>('/market/adr');
}

/* ------------------------------------------------------------------ *
 * 3.17 OTC
 * ------------------------------------------------------------------ */

export async function fetchOtc(): Promise<ApiOtc[]> {
  const data = await get<{ list: ApiOtc[] }>('/market/otc');
  return data?.list ?? [];
}

/* ------------------------------------------------------------------ *
 * 3.18 期权
 * ------------------------------------------------------------------ */

export async function fetchOptions(
  sort: 'volume' | 'openInterest' | 'iv' = 'volume',
): Promise<ApiOption[]> {
  const data = await get<{ list: ApiOption[] }>('/market/options', {
    query: { sort },
  });
  return data?.list ?? [];
}

/* ------------------------------------------------------------------ *
 * 3.19 CCASS
 * ------------------------------------------------------------------ */

export async function fetchCcass(code: string): Promise<ApiCcass> {
  return get<ApiCcass>(`/market/ccass/${encodeURIComponent(toBack(code))}`);
}
