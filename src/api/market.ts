/**
 * 行情接口
 *
 * ⚠️ **代码格式**：后端返回**带前缀**代码（`sh600519`），
 * 本模块统一转成前端**纯代码**（`600519`）后再返回。
 */
import { get, post } from './client';
import { MARKET_API_BASE } from './config';
import type { RequestOptions } from './client';
import {
  exchToFront,
  guessExch,
  toBack,
  toFront,
  toFrontDisambiguated,
  rememberCode,
  isIndexCode,
  canonicalIndexBack,
} from './codeAdapter';
import { QUOTES } from '../data/quotes';
import { normalizeDigits } from '../utils/format';
import type {
  ApiAdr,
  ApiBlockTrade,
  ApiCcass,
  ApiConstituent,
  ApiDistribution,
  ApiFundFlow,
  ApiFundFlowRank,
  ApiStockFundFlow,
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
 * 🆕 行情后端请求（2026-11-27）
 * ------------------------------------------------------------------ */

/**
 * ⭐ **自建行情后端的 GET**。
 *
 * ## 为什么
 *
 * 行情数据（快照 / K 线 / 盘口 / 指数 / 搜索）现在来自**我们自己写的后端**
 * （`MARKET_API_BASE`），不再来自老后端。
 *
 * ## 接口契约
 *
 * 我们的后端**原样复刻**了老后端的响应结构（`{code, message, data}`），
 * 字段也严格对齐 `src/api/types.ts` ⇒ **前端解析逻辑一行不用改**。
 *
 * ⚠️ 老后端的其它行情接口（`/market/rank` `/market/fund-flow`
 *    `/market/sectors` `/market/distribution` …）**没有数据源**，
 *    仍走老后端 ⇒ 那些函数里继续用 `get<>`，不改成 `mget<>`。
 */
function mget<T>(
  path: string,
  opts: Omit<RequestOptions, 'method' | 'body'> = {},
) {
  return get<T>(path, { ...opts, base: MARKET_API_BASE });
}

/* ------------------------------------------------------------------ *
 * 内部：把后端 quote 转成前端 `Quote`
 * ------------------------------------------------------------------ */
/**
 * ⭐ **成交额单位归一 + 均价推导**（2026-11-16 实测修复）。
 *
 * ## 问题
 *
 * 后端 `/market/quotes` 的 `amount` **单位不统一**（同一接口内混用「元」和「万元」）：
 *
 * | 标的 | `volume` | `p` | `amount` | `amount / (volume × p)` | 判定 |
 * |---|---|---|---|---|---|
 * | `sh600519` | 4,177,984 | 1435.26 | 5,954,834,070 | **0.993** | **元** ✅ |
 * | `sz000858` | 24,500,404 | 73.38 | 1,787,998,268 | **0.995** | **元** ✅ |
 * | `sh600036` | 76,740,311 | 42.93 | 3,284,164,445 | **0.997** | **元** ✅ |
 * | `hk00700` | 29,555,553 | 387 | 11,502,009,329 | **1.006** | **元** ✅ |
 * | `usTSLA` | 32,392,964 | 390.22 | 12,676,380,716 | **1.003** | **元** ✅ |
 * | `sz300750` | 30,299,500 | 237.7 | 724,422 | **0.0001** | **万元** ❌ |
 * | `sz002594` | 26,533,800 | 79.99 | 212,946 | **0.0001** | **万元** ❌ |
 * | `hk03690` | 24,952,585 | 69.8 | 176,495.58 | **0.0001** | **万元** ❌ |
 * | `usAAPL` | 40,027,467 | 356.27 | 1,431,862.35 | **0.0001** | **万元** ❌ |
 * | `usNVDA` | 365,796,552 | 162.85 | 5,924,864.82 | **0.0001** | **万元** ❌ |
 *
 * ⇒ 原样透传会让**宁德时代**显示「成交额 72.44万」而**茅台**显示「59.55亿」
 *    —— 同一页面里差了 10000 倍。
 *
 * ## 归一规则（**量价锚定**）
 *
 * 成交额的定义就是 `volume × price` ⇒ 用它做锚点：
 *
 * ```
 * ratio = amount / (volume × price)
 * 1. ratio ≈ 1        ⇒ 原值就是「元」           → 不动
 * 2. ratio ≈ 1e-4     ⇒ 原值是「万元」           → × 1e4
 * 3. ratio ≈ 1e-6     ⇒ 原值是「百万元」         → × 1e6
 * 4. ratio ≈ 1e2      ⇒ 原值是「分」/漏了 1e-2   → ÷ 1e2
 * 5. 都不匹配         ⇒ 数据本身不可信           → 返回 undefined（显示 --）
 * ```
 *
 * ⚠️ **只认 10 的整数次幂** —— 任意缩放都会把「真错的数据」洗成「看着对的数据」。
 *
 * ⚠️ **交叉验证**：`/market/kline` 的 `v` 与行情快照 `volume` **逐条一致**
 *    （实测 8/8）⇒ `volume` 可信 ⇒ 锚定可靠。
 *
 * ## 均价
 *
 * 后端 `avg` 与 `amount` **同源**（单位错时一起错，实测「万元」那组
 * `avg = 0.01 / 0.02 / 0.04`）⇒ 不再独立判断 `avg` 可不可信，
 * 而是**从归一后的成交额推导**：`均价 = 成交额 / 成交量`。
 */
function normalizeAmount(
  amount: unknown,
  volume: unknown,
  p: unknown,
): { amount?: number; avg?: number } {
  const a = typeof amount === 'number' ? amount : Number(amount);
  const v = typeof volume === 'number' ? volume : Number(volume);
  const price = typeof p === 'number' ? p : Number(p);
  if (!Number.isFinite(a) || a <= 0) return {};
  if (!Number.isFinite(v) || v <= 0) return {};
  if (!Number.isFinite(price) || price <= 0) return {};

  const anchor = v * price;
  if (!(anchor > 0)) return {};
  const ratio = a / anchor;

  /** 允许 30% 误差（后端有取整 / 均价微差） */
  const ok = (r: number) => Math.abs(r - 1) <= 0.3;

  let normalized: number | undefined;
  if (ok(ratio)) {
    normalized = a;
  } else {
    for (const k of [1e4, 1e6, 1e8, 1e-2, 1e-4]) {
      const scaled = a * k;
      if (ok(scaled / anchor)) {
        normalized = scaled;
        break;
      }
    }
  }
  /** 单位无法判定 ⇒ 宁可不显示，也不要显示错 10000 倍的数 */
  if (normalized === undefined) return {};

  return { amount: normalized, avg: normalized / v };
}

function toQuote(q: ApiQuote): Quote {
  /**
   * ⭐⭐⭐ **2026-11-28 修复（P0）—— 「同码不同物」消歧**。
   *
   * ⚠️ 老后端的美股代码是**裸大写**（`SH` = 做空标普500 ETF），
   *    而 A 股指数纯代码**也是 `SH`**（上证指数）
   * ⇒ 同码 ⇒ 行情互相覆盖 ⇒ 上证指数卡显示 ETF。
   *
   * ⇒ 用**名称**消歧（见 `codeAdapter.ts` 的 `toFrontDisambiguated`）。
   */
  const front = toFrontDisambiguated(q.code, q.name);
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
  /**
   * ⚠️ **`prev` 原样透传**（2026-11-16）。
   *
   * 之前这里做了「`prev` 偏离现价 50% 以上就置为 `p`」的清洗
   * ⇒ **已撤销** —— 那些异常值来自**小盘股**（成交价极低、波动剧烈），
   *    是**真实行情**，不是脏数据 ⇒ 前端不该替后端判断。
   */
  const prev = q.prev;
  /**
   * 成交额单位归一 + 均价推导（见 `normalizeAmount`）。
   *
   * ⚠️ **指数例外** —— 指数的 `volume` 多为 0（`HSI vol=0`、`YM vol=0`）
   *    ⇒ 无法用量价锚定 ⇒ 指数**原样透传**后端的 `amount` / `avg`。
   */
  const norm = idx
    ? {
        amount:
          typeof q.amount === 'number' && Number.isFinite(q.amount) && q.amount > 0
            ? q.amount
            : undefined,
        avg:
          typeof q.avg === 'number' && Number.isFinite(q.avg) && q.avg > 0 ? q.avg : undefined,
      }
    : normalizeAmount(q.amount, q.volume, q.p);

  return {
    code: front,
    name: q.name,
    mkt: q.mkt,
    exch: exchToFront(q.exch) ?? guessExch(q.code, q.mkt),
    p: q.p,
    prev,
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
    // ⚠️ `d` = **小数位数**（契约字段）。
    //    自建后端第一版误传「涨跌额」⇒ `toFixed(2640)` 抛 RangeError ⇒ 整页崩。
    //    ⇒ 这里统一夹紧（详见 `src/utils/format.ts` 的 `normalizeDigits`）。
    d: normalizeDigits(q.d),
    idx,
    live: q.live,
    open: q.open,
    high: q.high,
    low: q.low,
    volume: q.volume,
    /**
     * ⭐ **2026-11-16 成交额单位归一**（见 `normalizeAmount` 的实测取证）。
     * ⇒ 同一接口内的「元 / 万元」混用被统一成「元」。
     */
    amount: norm.amount,
    /**
     * ⚠️ **2026-11-14 实测** —— 后端行情快照带 `avg`（均价），此前被丢弃。
     *
     * ⚠️ **2026-11-16** —— 后端 `avg` 与 `amount` **同源**，单位错时一起错
     * （实测「万元」那组的 `avg` 是 `0.01` / `0.02` / `0.04` 这种值）。
     *
     * ⇒ **不再独立判断 `avg` 可不可信**，而是**从归一后的成交额推导**：
     *    `均价 = 成交额 / 成交量`（这本来就是均价的定义，且与成交额自洽）。
     *    后端 `avg` 仅在推导不出（成交额缺失）时作为兜底。
     */
    avg: norm.avg ?? (typeof q.avg === 'number' && Number.isFinite(q.avg) ? q.avg : undefined),
    /**
     * ⭐ **2026-11-14 后端新增** —— 主动买入 / 主动卖出 / 主动净额。
     *
     * 用途：详情页「资金流向 → 成交统计」的「主动买入 / 主动卖出」两行
     * 此前是 `--`（后端没数据）⇒ 现在有真实值。
     */
    activeBuy: q.activeBuy,
    activeSell: q.activeSell,
    activeNet: q.activeNet,
    /**
     * ⭐⭐ **2026-11-28 自建腾讯源** —— 换手率。
     *
     * ⚠️ **字段名坑**：后端原字段叫 `turnover_rate`，前端读 `turnover`
     * ⇒ **对不上 ⇒ 详情页「换手率」永远 `--`**。
     * ⇒ 两个都读（`turnover` 优先，`turnover_rate` 兜底）。
     */
    turnover:
      typeof q.turnover === 'number' && Number.isFinite(q.turnover)
        ? q.turnover
        : typeof q.turnover_rate === 'number' && Number.isFinite(q.turnover_rate)
          ? q.turnover_rate
          : undefined,
    /**
     * ⭐⭐ **2026-11-28 自建腾讯源** —— 股本（⇒ 市值可算）。
     */
    totalShares: q.totalShares,
    floatShares: q.floatShares,
    floatMarketCap: q.floatMarketCap,
    /**
     * ⭐⭐ **2026-11-28** —— **数据时刻**（Unix 秒）。
     *
     * ⇒ 休市日用它算「快照截止日」（见 `src/utils/marketHoliday.ts`）。
     */
    t: typeof q.t === 'number' && Number.isFinite(q.t) && q.t > 0 ? q.t : undefined,
    marketCap: q.marketCap,
    mktCap: q.mktCap,
    pe: q.pe,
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
 * @param enrich 是否补齐腾讯字段（市值 / 换手率 / 主动买卖）
 *
 * ⚠️⚠️ **2026-11-30 P0** —— `enrich` 默认 **0**。
 *
 * ## 为什么
 *
 * 后端 `enrich=1`（默认）会**同步爬腾讯**（每标的 120ms 间隔）
 * ⇒ **阻塞 uvicorn 事件循环** ⇒ 实测 `GET /health`（纯内存接口）
 *    都要 **33.9 秒** ⇒ **所有接口全部排队** ⇒ 前端轮询持续触发
 *    ⇒ 恶性循环（用户反馈「打开 App 超 10 秒就卡死」）。
 *
 * ⇒ 轮询 / 列表 / 快照一律 `enrich=0`（**只读 Redis 缓存**，< 100ms）；
 *    只有**详情页首次打开**才需要 `enrich=1`（慢一次没关系）。
 */
export async function fetchQuotes(
  market?: 'CN' | 'HK' | 'US',
  codes?: string[],
  enrich = 0,
): Promise<Quote[]> {
  const data = await mget<{ list: ApiQuote[] }>('/market/quotes', {
    query: {
      market,
      codes: codes?.length ? codes.map((c) => toBack(c)).join(',') : undefined,
      enrich: enrich ? 1 : 0,
    },
  });
  return (data?.list ?? []).map(toQuote);
}

/**
 * ⚠️⚠️⚠️ **2026-11-29 性能修复（P0）—— 全市场轮询走 `light=1`**。
 *
 * ## 症状
 * 首页每 **5 秒**下载 **7.3 MB**（CN 2.0MB + HK 1.0MB + US 4.4MB）
 * ⇒ 首屏要等好几秒，用户反馈「加载好久都没出来」。
 *
 * ## 修法
 * 后端 `/market/quotes` 新增 `light=1` 参数 ⇒ 只返回列表页必要字段
 * ⇒ **体积减少约 70%**。
 *
 * ⚠️ **详情页仍走 `codes=` 精确查询（不带 `light`）**
 *    —— 市值 / 换手率 / 主动买卖 / 五档都在那里。
 *
 * ⚠️ **为什么不能省 `t` / `idx` / `change` / `d`**：
 *    - `t` —— 休市快照时刻判定（`recordSnapshotTs`）
 *    - `idx` —— 指数标记（防串台 + 过滤指数）
 *    - `change` —— CN/HK 的 `prev` 不可信（`p == prev`）⇒ 涨跌幅只能靠它
 *    - `d` —— 小数位（`toFixed` 用）
 */
export async function fetchQuotesLight(
  market?: 'CN' | 'HK' | 'US',
): Promise<Quote[]> {
  const data = await mget<{ list: ApiQuote[] }>('/market/quotes', {
    query: { market, light: 1, enrich: 0 },
  });
  return (data?.list ?? []).map(toQuote);
}

/**
 * ⭐⭐⭐ **2026-12-01 P0 —— 分页拉取**（交易大厅首屏只取前 N 条）。
 *
 * ## 为什么
 *
 * 交易大厅用 `FlatList`（虚拟化）⇒ **首屏只渲染 ~30 行**，
 * 但之前要**下载整个市场**（CN 5581 条 = 727 KB 解压 / 130 KB 传输 / 440 ms）。
 *
 * ⇒ 现在：首屏只取 **50 条** ⇒ **6.6 KB** / 264 ms
 * ⇒ 用户下拉/上拉翻页时再取下一段。
 *
 * ## 与 `fetchQuotesLight` 的区别
 *
 * | | `fetchQuotesLight` | **`fetchQuotesPage`** |
 * |---|---|---|
 * | 用途 | 轮询 / 快照（要全量） | **列表分页**（要第 N 段） |
 * | `limit` | 不传（全部） | 传 `limit` |
 * | `offset` | 不传 | 传 `offset` |
 *
 * ⚠️ **后端 `limit` 是在 `HGETALL` 之后切的** ⇒ 服务端固定成本（~250 ms）跑不掉，
 *    但**传输量**大幅下降 ⇒ 弱网 / 国际链路受益最大。
 */
export async function fetchQuotesPage(
  market: 'CN' | 'HK' | 'US',
  offset: number,
  limit: number,
): Promise<{ list: Quote[]; total: number }> {
  const data = await mget<{ list: ApiQuote[]; total?: number }>('/market/quotes', {
    query: { market, light: 1, enrich: 0, offset, limit },
  });
  return {
    list: (data?.list ?? []).map(toQuote),
    total: data?.total ?? (data?.list?.length ?? 0),
  };
}

/**
 * 安全版（失败返回空数组）
 *
 * ⚠️ **2026-11-30** —— `enrich` 默认 **0**（不触发腾讯爬取，不阻塞后端）。
 */
export async function safeQuotes(
  market?: 'CN' | 'HK' | 'US',
  codes?: string[],
  enrich = 0,
): Promise<Quote[]> {
  try {
    return await fetchQuotes(market, codes, enrich);
  } catch {
    return [];
  }
}

/**
 * ⚠️⚠️ **2026-11-29** —— 全市场轮询的安全版（走 `light=1`）。
 *
 * ⚠️ **注意**：带 `codes` 时**不能用** `light`（详情页要全字段）⇒ 走 `safeQuotes`。
 */
export async function safeQuotesLight(
  market?: 'CN' | 'HK' | 'US',
): Promise<Quote[]> {
  try {
    return await fetchQuotesLight(market);
  } catch {
    return [];
  }
}

/**
 * ⭐ **2026-11-19 P0 性能** —— **按代码精确拉取**（安全版）。
 *
 * ## 为什么需要
 *
 * 后端 `GET /market/quotes`（不带 `codes`）**极慢**（实测 3.7~28.8 秒），
 * 而带 `codes` 时**极快**（实测 4 条 91ms / 6 条 133ms）。
 *
 * ⇒ 首屏只需要「指数 + 自选 + 持仓」那几十个标的时，
 *    **绝不能**拉 200 条全量。
 *
 * ⚠️ **与 `safeQuotes(market, codes)` 的区别** ——
 *    这里把 `market` 一起传给 `toBack(code, market)`，
 *    让 A 股沪/深市推断更准（`6/9` 开头 → 沪，其余 → 深）。
 *
 * @param market 市场（帮助推断 A 股沪/深）
 * @param codes  前端纯代码数组（如 `['600519','00700','AAPL']`）
 */
export async function safeQuotesByCodes(
  market: 'CN' | 'HK' | 'US' | undefined,
  codes: string[],
  enrich = 0,
): Promise<Quote[]> {
  if (!codes?.length) return [];
  try {
    // ⚠️⚠️ **2026-11-28 修复 —— 必须走 `mget`（自建行情后端）**
    //   原来这里用的是 `get<>` ⇒ 打的是**老后端** `api.oqmpgz.cn`
    //   ⇒ `fetchQuotesShared`（所有页面的行情源）优先调用本函数
    //   ⇒ **我们自建的库/采集器完全没被前端用上**。
    //   ⇒ 现在统一走 `MARKET_API_BASE`（`data.vbkr.app`）。
    //
    // ⚠️⚠️ **2026-11-30 P0** —— `enrich=0`（默认）⇒ **不触发腾讯爬取**。
    //   后端 `enrich=1` 会同步爬腾讯 ⇒ **阻塞整个事件循环**
    //   （实测 `/health` 都要 33.9 秒）⇒ 轮询类请求必须传 0。
    const data = await mget<{ list: ApiQuote[] }>('/market/quotes', {
      query: {
        market,
        codes: codes.map((c) => toBack(c, market)).join(','),
        enrich: enrich ? 1 : 0,
      },
    });
    return (data?.list ?? []).map(toQuote);
  } catch {
    return [];
  }
}

/* ------------------------------------------------------------------ *
 * 3.2 指数列表
 * ------------------------------------------------------------------ */

export interface IndexQuote {
  code: string;
  /**
   * ⭐⭐⭐ **2026-11-30 P0（方案 B）** —— **后端原始指数码**。
   *
   * ⚠️ `code` 是**前端纯码**（`SH` / `DJI`）⇒ 丢了后端码
   *    ⇒ 就没法往 `indexPrices`（**后端码**做键）里写
   *    ⇒ 指数实时价这条链路就断了。
   *
   * ⇒ 这里保留后端原码（`sh000001` / `YM` / `rt_hkHSI`）。
   */
  backCode?: string;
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
  /**
   * ⭐⭐ **2026-11-28** —— **数据时刻**（Unix **秒**）。
   *
   * ⇒ 休市日用它算「快照截止日」（见 `src/utils/marketHoliday.ts`）。
   */
  t?: number;
}

export async function fetchIndices(): Promise<IndexQuote[]> {
  const data = await mget<{ list: ApiIndex[] }>('/market/indices');
  return (data?.list ?? []).map((i) => {
    /**
     * ⚠️ **2026-11-12** —— 后端指数清单返回的是**纯代码**：
     *   `YM`（道琼斯）/ `000300`（沪深300）/ `HSI2611`（恒指期货）…
     * ⇒ 归一化到前端静态表用的代码（`DJI` / `HS300` / `HSIF`），
     *    否则指数卡 `QUOTES[code]` 查不到 → 空白。
     */
    const front = toFront(i.code);
    rememberCode(i.code, front);
    /**
     * ⭐⭐⭐ **2026-11-30 P0（方案 B）** —— 保留**后端原码**（**规范化**）。
     *
     * ⚠️ 后端 `/market/indices` 返回的是**裸码**（`YM` / `000300` / `sh000001`）
     *    而 WS 推送的是 `hf_YM` / `sh000300`
     *    ⇒ 不规范化就会写进 `indexPrices` 的**两个不同表项**
     *    ⇒ 表现为「推送来了也不动」/「推送来了又跳回去」。
     *
     * ⇒ 统一成 **WS 形态**（`canonicalIndexBack`）⇒ 两边写同一格。
     */
    return { ...i, code: front, backCode: canonicalIndexBack(i.code) };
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
   *
   * ⚠️⚠️ **2026-11-30 P0 —— 超时放宽到 30s**。
   *
   * 后端第一次请求要去**爬东财 datacenter**（名单缓存 6 小时）⇒ 冷启动
   * 实测 **8~14s**（浏览器实测 13.6s）⇒ 默认 15s 超时**边缘** ⇒
   * 「上证指数成分股」整块空白（用户反馈「上证指数的成分股没了」）。
   *
   * ⇒ 这里放宽到 **30s** ⇒ 冷启动能等到；缓存命中后是 **< 100ms**。
   */
  const candidates = [indexCode, toBack(indexCode)];
  let raw: ApiConstituent[] = [];

  for (const c of candidates) {
    if (!c) continue;
    try {
      // ⭐ 2026-11-28 —— 迁到自建后端
      //   （A 股指数我们自己爬东财 datacenter 成分；港美股指数同理）
      const data = await mget<{ list: ApiConstituent[] }>(
        `/market/indices/${encodeURIComponent(c)}/constituents`,
        { timeout: 30000 },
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

/**
 * ⭐ **K 线周期**（2026-11-16 后端已支持分钟级原生周期）。
 *
 * | period    | 粒度 | 说明 |
 * |---|---|---|
 * | `min`      | 1 分钟 | 最近 300 根 |
 * | `fiveDay`  | 5 分钟 | 5 日 × 48 根（240 根） |
 * | `min15`    | 15 分钟 | ⭐ 后端原生（2026-11-16 上线） |
 * | `min30`    | 30 分钟 | ⭐ 后端原生 |
 * | `hour1`    | 1 小时 | ⭐ 后端原生 |
 * | `hour4`    | 4 小时 | ⭐ 后端原生 |
 * | `day`/`week`/`month` | 日/周/月 K | — |
 */
export type KlinePeriod =
  | 'min'
  | 'day'
  | 'week'
  | 'month'
  | 'fiveDay'
  | 'min15'
  | 'min30'
  | 'hour1'
  | 'hour4';

/**
 * ⭐⭐ **2026-11-28** —— **K 线请求去重 + 短 TTL 缓存**。
 *
 * ## 用户反馈
 *
 * > 「为何K线这些第一次打开加载这么慢，有没有办法让他很快速的加载出来，优化一下。」
 *
 * ## 根因
 *
 * 1. **首屏会同时发多个 K 线请求** —— 详情页有 `KLineChart`（自己 fetch）
 *    + `useRemoteKline`（另一个 hook 也 fetch）⇒ **同一 (code, period, limit)
 *    请求了两次**；
 * 2. **指数 K 线是后端实时爬的**（首次 2.3 秒）⇒ 每个周期都要等 2.3 秒。
 *
 * ## 修法
 *
 * 1. **飞行中请求去重** —— 同 key 的并发请求**复用同一个 Promise**
 *    ⇒ 首屏只发 1 次网络请求；
 * 2. **短 TTL 结果缓存**（30 秒）⇒ 切页面回来**秒开**。
 *
 * ⚠️ 缓存 key 含 `limit` ⇒ 「首屏 60 根」和「回看 500 根」不会互相污染。
 */
const klineInflight = new Map<string, Promise<ApiKlineResult>>();
/** 已完成请求的缓存（key → { at, data }） */
const klineCache = new Map<string, { at: number; data: ApiKlineResult }>();
/** 缓存 TTL（毫秒） */
const KLINE_CACHE_TTL = 30_000;
/**
 * ⚠️ **2026-11-29** —— **stale-while-revalidate 的最大可用时长**（毫秒）。
 *
 * 缓存过了 `KLINE_CACHE_TTL`（30 秒）后，若还在这个窗口内（5 分钟），
 * ⇒ **先返回旧数据**，后台静默刷新 ⇒ 页面秒开。
 */
const KLINE_STALE_TTL = 5 * 60_000;

export async function fetchKline(
  code: string,
  period: KlinePeriod = 'day',
  limit?: number,
): Promise<ApiKlineResult> {
  const back = toBack(code);
  const cacheKey = `${back}|${period}|${limit ?? ''}`;

  // ---- ① 短 TTL 缓存 ----
  const cached = klineCache.get(cacheKey);
  if (cached && Date.now() - cached.at < KLINE_CACHE_TTL) {
    return cached.data;
  }

  // ---- ② 飞行中请求去重 ----
  const inflight = klineInflight.get(cacheKey);
  if (inflight) return inflight;

  const p = (async () => {
    try {
      const data = await mget<ApiKlineResult>('/market/kline', {
        query: { code: back, period, limit },
      });
      const fixed = normalizeKline(data);
      klineCache.set(cacheKey, { at: Date.now(), data: fixed });
      return fixed;
    } finally {
      klineInflight.delete(cacheKey);
    }
  })();

  klineInflight.set(cacheKey, p);

  // ---- ③ ⚠️ **stale-while-revalidate**（2026-11-29）----
  //
  // 用户反馈「个股详情页 K 线获取很慢」。
  //
  // 后端已经加了 Redis 缓存（命中 < 20ms），
  // 但**首次**打开某只票仍然要等 0.4~3.5 秒。
  //
  // ⇒ 这里加一层「**过期数据先给，后台再更新**」：
  //   - 缓存虽过了 TTL，但**还没过期太久**（< 5 分钟）
  //   - ⇒ **立刻返回旧数据**（页面秒开），同时后台静默刷新
  //   - ⇒ 用户看的是**上一根 K 线之前的画面**（最多差一根）
  //   - ⇒ 下次进入就是最新的
  //
  // ⚠️ 对**分钟级**（分时 / 15分钟 / 1小时）也生效 —— 因为后端已有 Redis 缓存，
  //    刷新代价极小（< 30ms），不需要让用户干等。
  const stale = cached;
  if (stale && Date.now() - stale.at < KLINE_STALE_TTL) {
    // 后台刷新（不 await，不阻塞返回）
    void p.catch(() => {});
    return stale.data;
  }

  return p;
}

/**
 * ⭐⭐ **2026-11-28** —— **K 线数据修正**（零值 OHLC + 矛盾 OHLC）。
 *
 * ⚠️ **2026-11-12 实测** —— 后端对 **A 股指数**返回：
 *   `[{t, o:0, h:0, l:0, c:3655.6556, v:0}]` —— **开/高/低全是 0**。
 * ⇒ 页面按 `h/l` 算纵轴范围时会得到 `mx = mn = 0`，
 *   进而算出 `Y(c) ≈ -687,257` ⇒ SVG 渲染出**68 万像素高**的退化矩形
 *   ⇒ 安卓 `react-native-svg` 处理这种坐标会出问题。
 *
 * ⚠️⚠️ **2026-11-16 实测** —— 后端**港股分钟级**周期返回的 K 线存在**逻辑矛盾**
 *   （实测 `hk00700` `min15` 124 根里 **21 根**有问题）：
 *
 * ```json
 * { "o": 421.6, "h": 421.2, "l": 420.6, "c": 421 }   ← 开盘价 > 最高价
 * { "o": 416.6, "h": 418.4, "l": 418.4, "c": 418.4 } ← 开盘价 > 最高价
 * { "o": 409.2, "h": 410.2, "l": 409.4, "c": 409.6 }  ← 最低价 > 收盘价
 * ```
 *
 * ⇒ 蜡烛图会画出**负高度**的实体（`rect` 高度为负 ⇒ SVG 渲染异常），
 *   且纵轴范围计算失真。
 *
 * ⇒ 统一修正为：`h = max(o,h,l,c)`、`l = min(o,h,l,c)`。
 */
function normalizeKline(data: ApiKlineResult | null): ApiKlineResult {
  const list = (data?.list ?? []).map((k) => {
    const c = toFiniteNum(k.c);
    const oRaw = toFiniteNum(k.o);
    const hRaw = toFiniteNum(k.h);
    const lRaw = toFiniteNum(k.l);
    /** 零值兜底 */
    const o = oRaw > 0 ? oRaw : c;
    const h0 = hRaw > 0 ? hRaw : Math.max(o, c);
    const l0 = lRaw > 0 ? lRaw : Math.min(o, c);
    /** ⭐ 矛盾修正 —— 保证 `l ≤ min(o,c) ≤ max(o,c) ≤ h` */
    const h = Math.max(h0, o, l0, c);
    const l = Math.min(l0, o, h0, c);
    return {
      ...k,
      o,
      h,
      l,
      c,
      v: toFiniteNum(k.v),
    };
  });
  return { ...(data ?? ({ list: [], period: '', prevClose: 0 } as ApiKlineResult)), list };
}

/* ------------------------------------------------------------------ *
 * 3.5 五档盘口
 * ------------------------------------------------------------------ */

export async function fetchOrderBook(code: string): Promise<ApiOrderBookResult> {
  const data = await mget<ApiOrderBookResult>('/market/order-book', {
    query: { code: toBack(code) },
  });
  return { bids: data?.bids ?? [], asks: data?.asks ?? [] };
}

/* ------------------------------------------------------------------ *
 * 3.5b ⭐ **按需订阅五档盘口**（2026-11-28）
 * ------------------------------------------------------------------ */

/**
 * ⭐⭐ **页面打开才订阅盘口**（2026-11-28 新增）。
 *
 * ## 背景（实测）
 *
 * 1. **TickFlow WS 硬上限 200 个订阅标的**
 *    ⇒ 之前一次订 20,856 只 ⇒ 服务端直接拒绝
 *    ⇒ `exceeded max 200 symbols` ⇒ **整条流停推**（quotes 也一起没了）。
 * 2. **盘口上限 15 只**
 *    ⇒ 之前按「成交额最大」挑 15 只 ⇒ **和用户正在看的股票完全无关**
 *    ⇒ 详情页 / 交易页的五档盘口**永远是空的**。
 *
 * ## 新机制
 *
 * ```
 * 页面挂载 → subscribeDepth([code])  → POST /market/depth-subscribe
 *          → 后端写入 Redis md:depth:subs → collector 3 秒内读到
 *          → WS 重连并订阅该标的的 depth ⇒ 盘口开始推送
 * 页面卸载 → unsubscribeDepth([code])
 * ```
 *
 * ⚠️ 后端最多同时保留 **15 只**（数据源上限）⇒ 超了挤掉最早的。
 *
 * @param action `'sub'` 订阅 / `'unsub'` 退订
 */
export async function updateDepthSubscription(
  codes: string[],
  action: 'sub' | 'unsub' = 'sub',
): Promise<void> {
  if (!codes.length) return;
  try {
    await post(
      '/market/depth-subscribe',
      { action, codes: codes.map((c) => toBack(c)) },
      { base: MARKET_API_BASE },
    );
  } catch {
    /* 盘口是增强功能 ⇒ 失败不影响页面 */
  }
}

/** 订阅盘口（页面打开时） */
export function subscribeDepth(codes: string[]): Promise<void> {
  return updateDepthSubscription(codes, 'sub');
}

/** 退订盘口（页面关闭时） */
export function unsubscribeDepth(codes: string[]): Promise<void> {
  return updateDepthSubscription(codes, 'unsub');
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
  const data = await mget<{ list: ApiSearchItem[] }>('/market/search', {
    query: { keyword, market, limit },
  });
  return (data?.list ?? []).map((s) => {
    const front = toFront(s.code);
    rememberCode(s.code, front);
    return { ...s, code: front };
  });
}

/**
 * ⭐⭐ **2026-11-23** —— **搜索结果 → 完整 `Quote`**。
 *
 * ## 为什么需要
 *
 * 交易大厅（`TradingHallScreen`）原来只在**本地**过滤：
 * ```ts
 * backendCodes.filter((code) => ALL_QUOTES[code]?.name.includes(kw) || ...)
 * ```
 * 而 `backendCodes` 来自 `GET /market/quotes`（**只返回前 200 条**，按代码排序）
 * ⇒ 排在 200 名之后的股票（如 `000589` / `000001` / `688xxx` 之外的大量标的）
 *    **根本不在 `backendCodes` 里** ⇒ 永远搜不出来
 *    ⇒ 用户反馈「交易大厅的搜索框无法搜索个股」。
 *
 * ## 现在的做法
 *
 * 走**后端搜索** `GET /market/search?keyword=`（实测 25ms 返回全字段），
 * 并把结果转成 `Quote` ⇒ 页面直接渲染（名字 / 价格 / 涨跌幅都有）。
 *
 * ⚠️ 后端搜索结果的 `code` 已是**纯代码**（`600519` / `00700` / `AAPL`），
 *    `toFront()` 已做过一次归一化。
 */
export async function fetchSearchQuotes(
  keyword: string,
  market?: 'CN' | 'HK' | 'US',
  limit = 30,
): Promise<Quote[]> {
  const items = await fetchSearch(keyword, market, limit);
  return items.map((s): Quote => {
    const front = toFront(s.code);
    rememberCode(s.code, front);
    return {
      code: front,
      name: s.name,
      mkt: s.mkt,
      exch: guessExch(s.code, s.mkt),
      p: s.p,
      prev: s.prev,
      d: s.d ?? 2,
      idx: isIndexCode(front),
      /**
       * ⚠️ 后端 `/market/search` **不返回 `change`** ⇒ 留 `undefined`
       *   ⇒ `calcChange()` 走「昨收可信」分支自算涨跌幅（`prev !== p` 时正确）。
       */
      change: undefined,
    };
  });
}

/* ------------------------------------------------------------------ *
 * 3.7 涨跌分布
 * ------------------------------------------------------------------ */

export async function fetchDistribution(
  market: 'CN' | 'HK' | 'US',
): Promise<ApiDistribution> {
  // ⭐ 2026-11-28 —— 迁到自建后端（从 `md_tick` 最新快照分桶算出来）
  return mget<ApiDistribution>('/market/distribution', { query: { market } });
}

/* ------------------------------------------------------------------ *
 * 3.8 / 3.9 行业板块
 * ------------------------------------------------------------------ */

export async function fetchSectors(): Promise<ApiSector[]> {
  // ⭐ 2026-11-28 —— 迁到自建后端（用 tickflow 的申万行业 universe 自己算）
  const data = await mget<{ list: ApiSector[] }>('/market/sectors');
  return data?.list ?? [];
}

export async function fetchSectorDetail(
  name: string,
): Promise<ApiSectorDetail> {
  // ⭐ 2026-11-28 —— 迁到自建后端
  const data = await mget<ApiSectorDetail>(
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
  const data = await mget<{ list: ApiRankItem[]; total: number }>('/market/rank', {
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
  /**
   * ⭐⭐⭐ **超时（毫秒）**（2026-11-29）。
   *
   * ⚠️ `/market/fund-flow` 是**大盘口径**，要扫 **134 万行** 1m K
   * ⇒ 冷启动实测 **16.5 s**（5d **71.7 s**）⇒ **默认 15 s 必然超时**。
   *
   * ⇒ 只有「大盘资金流」独立页（`FundFlowScreen`）才需要放宽到 60 s；
   *    个股页**只在个股接口失败时兜底调用**（同样放宽）。
   */
  timeout?: number,
): Promise<ApiFundFlow> {
  // ⭐ 2026-11-28 —— 迁到自建后端（从 `md_tick` 逐笔算主力净流入）
  return mget<ApiFundFlow>('/market/fund-flow', {
    query: { market, period, days },
    timeout,
  });
}

export async function fetchFundFlowRanking(
  market: 'CN' | 'HK' | 'US',
  type: 'index' | 'stock',
): Promise<ApiFundFlowRank[]> {
  const data = await mget<{ list: ApiFundFlowRank[] }>('/market/fund-flow/ranking', {
    query: { market, type },
  });
  return data?.list ?? [];
}

/**
 * ⭐⭐⭐ **个股资金流向**（2026-11-28）。
 *
 * ⚠️ `/market/fund-flow` **只有大盘口径**（无 `code` 参数）
 * ⇒ 个股页要真正的「主力流入 / 散户流入 / 主力流出 / 散户流出」
 * ⇒ 必须走这个**个股维度**的接口。
 *
 * @param code 前端纯代码（`600519` / `AAPL` / `00700`）
 * @param days 天数（1 = 当日；5 = 近 5 日）
 */
export async function fetchStockFundFlow(
  code: string,
  days = 1,
): Promise<ApiStockFundFlow | null> {
  try {
    return await mget<ApiStockFundFlow>('/market/fund-flow/stock', {
      query: { code: toBack(code), days },
    });
  } catch {
    return null;
  }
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
  // ⭐ 2026-11-28 —— 迁到自建后端（A 股自己爬东财 datacenter）
  const data = await mget<{ list: ApiBlockTrade[]; total: number }>(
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
  // ⭐ 2026-11-28 —— 迁到自建后端（自己爬 Yahoo 盘前/盘后）
  return mget<ApiPrePost>('/market/pre-post', { query: { session } });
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
