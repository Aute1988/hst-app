/**
 * 行情接口
 *
 * ⚠️ **代码格式**：后端返回**带前缀**代码（`sh600519`），
 * 本模块统一转成前端**纯代码**（`600519`）后再返回。
 */
import { get } from './client';
import {
  exchToFront,
  guessExch,
  toBack,
  toFront,
  rememberCode,
  isIndexCode,
} from './codeAdapter';
import { QUOTES } from '../data/quotes';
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
  /**
   * ⚠️ **指数标记**（2026-11-12）。
   *
   * 后端 `/market/quotes` **不返回 `idx` 字段** ⇒ 若原样透传，
   * 指数（`SH` / `SZ` / `HSI` / `YM` …）会被当个股混进
   * 交易大厅 / 榜单 / 选股器 / 搜索建议 的清单。
   *
   * ⇒ 后端给了 `idx` 就用它；没给则按**已知指数代码全集**判定。
   */
  const idx = q.idx === true || isIndexCode(front);
  return {
    code: front,
    name: q.name,
    mkt: q.mkt,
    exch: exchToFront(q.exch) ?? guessExch(q.code, q.mkt),
    p: q.p,
    prev: q.prev,
    /**
     * ⚠️ **`change` 透传**（2026-11-14 全接口实测复核）。
     *
     * ## 实测口径（**CN/HK = 涨跌幅 %；US 不可用**）
     *
     * | 取证 | 结论 |
     * |---|---|
     * | `/market/indices` 同条目另有 `change_price`（涨跌额）：`IXIC change=-0.91, change_price=-229.82`，`-229.82/25136.27*100 = -0.9143%` | `change` = **%** |
     * | 板块成分股 `change` 与 `/market/rank.change` **逐条一致**（39/39）；板块 `change` 又与其成分股均值吻合 | 那两者 = **%** |
     * | A股 `change` 按 **%** 反推昨收 → **16/16** 落在 `[low, high]` 区间内 | A股 `change` = **%** |
     * | 港股 `change` 按 **%** 反推 → 8/11 落区间（按额仅 7/11） | 港股更接近 **%** |
     * | 美股 `change` 与真实值**完全对不上**（`gb_nvda change=-4.86` vs 真 `+0.082%` / 额 `+0.135`） | **US 忽略 `change`** |
     *
     * ⚠️ 后端 `prev` 不可信（CN/HK 100% `p == prev`）
     * ⇒ 必须带上 `change`，否则页面用 `p - prev` 自算会恒为 0（显示灰色）。
     *
     * ⚠️ **口径换算统一在 `src/utils/format.ts` 的 `calcChange()` 里做**
     *    （美股走 `prev` 分支、CN/HK 走 `%` 分支）⇒ 页面不要直接用此字段。
     */
    change: typeof q.change === 'number' && Number.isFinite(q.change) ? q.change : undefined,
    d: q.d,
    idx,
    live: q.live,
    open: q.open,
    high: q.high,
    low: q.low,
    volume: q.volume,
    amount: q.amount,
    /** ⚠️ **2026-11-14 实测** —— 后端行情快照带 `avg`（均价），此前被丢弃 */
    avg: q.avg,
    /**
     * ⭐ **2026-11-14 后端新增** —— 主动买入 / 主动卖出 / 主动净额。
     *
     * 用途：详情页「资金流向 → 成交统计」的「主动买入 / 主动卖出」两行
     * 此前是 `--`（后端没数据）⇒ 现在有真实值。
     */
    activeBuy: q.activeBuy,
    activeSell: q.activeSell,
    activeNet: q.activeNet,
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
  /**
   * ⚠️ **涨跌幅 %**（2026-11-14 实测，见 `ApiIndex.change` 的取证）。
   */
  change?: number;
  /** ⚠️ **涨跌额**（后端仅美股指数填了；A/港股恒为 0） */
  change_price?: number;
}

export async function fetchIndices(): Promise<IndexQuote[]> {
  const data = await get<{ list: ApiIndex[] }>('/market/indices');
  return (data?.list ?? []).map((i) => {
    /**
     * ⚠️ **2026-11-12** —— 后端指数清单返回的是**纯代码**：
     *   `YM`（道琼斯）/ `000300`（沪深300）/ `HSI2611`（恒指期货）…
     * ⇒ 归一化到前端静态表用的代码（`DJI` / `HS300` / `HSIF`），
     *    否则指数卡 `QUOTES[code]` 查不到 → 空白。
     */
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
  /**
   * ⚠️ **必须用「纯前端代码」请求**（2026-11-12 实测修正）。
   *
   * 后端成分股接口 `/market/indices/{code}/constituents` 实测：
   *   - `SH` / `sz399001` / `CYB` / `KC50` / `HSTECH` / `IXIC` / `SPX` → **正常返回成分股**
   *   - `gb_$ixic` / `gb_$inx` → **返回指数行情列表**（`{code,name,mkt,p,prev,d}`，无 `c`/`w`）
   *
   * 之前用 `toBack(indexCode)` ⇒ 美股指数传的是 `gb_$ixic`
   * ⇒ 页面拿到没有 `c` / `w` 的数据 ⇒ `w.toFixed(2)` 抛
   *   `TypeError: Cannot read properties of undefined (reading 'toFixed')`
   * ⇒ 渲染期崩溃 ⇒ **APP 闪退**（用户反馈「点指数进去再回就闪退」的真因）。
   *
   * ⇒ 现在：**直接用纯代码**；纯代码拿不到时才回退 `toBack()`。
   */
  const candidates = [indexCode, toBack(indexCode)];
  let raw: ApiConstituent[] = [];

  for (const c of candidates) {
    if (!c) continue;
    try {
      const data = await get<{ list: ApiConstituent[] }>(
        `/market/indices/${encodeURIComponent(c)}/constituents`,
      );
      const list = data?.list ?? [];
      /**
       * 判定「是不是成分股」—— 有 `w`（权重）才是。
       * 传错代码格式时后端会返回指数行情列表（无 `w`）。
       */
      if (list.some((x) => x?.w !== undefined && x?.w !== null)) {
        raw = list;
        break;
      }
    } catch {
      /* 试下一个候选 */
    }
  }

  const seen = new Set<string>();
  const out: Constituent[] = [];
  for (const c of raw) {
    if (!c?.code) continue;
    const front = toFront(c.code);
    rememberCode(c.code, front);
    if (seen.has(front)) continue;
    seen.add(front);
    /**
     * ⚠️ **美股成分股的 `name` 字段错位**（2026-11-12 实测）：
     *   后端返回 `{"name":"usAAPL","code":"AAPL"}` —— `name` 里塞的是**代码**，
     *   真正的中文名丢了。
     * ⇒ 判定：`name` 长得像代码 ⇒ 用静态行情表的名字兜底。
     */
    const name = looksLikeCode(c.name) ? (QUOTES[front]?.name ?? front) : c.name;
    out.push({
      name: name || front,
      code: front,
      p: toFiniteNum(c.p),
      c: toFiniteNum(c.c),
      w: toFiniteNum(c.w),
    });
  }
  return out;
}

/** 判断字符串是否「长得像证券代码」（用于识别后端 name 字段错位） */
function looksLikeCode(v: unknown): boolean {
  if (typeof v !== 'string' || !v) return false;
  // 含中文 ⇒ 一定是真名字
  if (/[\u4e00-\u9fa5]/.test(v)) return false;
  return /^(us|gb|hk|sh|sz)?[A-Za-z0-9.\-]{1,12}$/.test(v);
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

/**
 * 大盘资金流向。
 *
 * @param market 市场
 * @param period 周期（后端 `period` 字段，如 `5d`；不传 = 当日）
 * @param days   天数（后端 `days` 字段；不传 = 后端默认）
 *
 * ⚠️ **2026-11-14 后端新增字段**（实测样本见 `ApiFundFlow`）：
 *   `period` / `days` / `trend[]`（近 N 日主力净额序列）/
 *   `real` / `turnover` / `activeBuy` / `activeSell` / `activeNet` / `trackCount`
 *
 * ⚠️ 老版本后端**没有**这些字段 ⇒ 前端全部按「可选」处理，缺失时降级。
 */
export async function fetchFundFlow(
  market: 'CN' | 'HK' | 'US',
  period?: string,
  days?: number,
): Promise<ApiFundFlow> {
  return get<ApiFundFlow>('/market/fund-flow', {
    query: { market, period, days },
  });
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
