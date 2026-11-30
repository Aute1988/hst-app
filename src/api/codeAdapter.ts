/**
 * 证券代码格式适配
 *
 * ## 问题
 *
 * 后端返回的代码**带市场前缀**（腾讯/新浪行情格式）：
 *
 * | 类型 | 后端 | 前端原型 |
 * |---|---|---|
 * | A股 | `sh600519` / `sz000858` | `600519` / `000858` |
 * | 港股指数 | `rt_hkHSI` | `HSI` |
 * | 港股期货 | `HSI2611` | `HSIF` |
 * | 美股指数 | `hf_YM` / `gb_$ixic` / `gb_$inx` | `DJI` / `IXIC` / `SPX` |
 * | 美股个股 | `usAAPL` | `AAPL` |
 *
 * 全站有 60+ 处引用代码（自选、搜索、订单、持仓、K 线、盘口…），
 * 直接改前端所有硬编码风险大 ⇒ **在 API 适配层统一转换**。
 *
 * ## 策略
 *
 * 1. **对外（前端）保持纯代码**（`600519` / `HSI` / `AAPL`）—— 现有页面零改动；
 * 2. **对内（请求后端）转成带前缀格式**；
 * 3. 转换是**双向**的，且对未知格式**原样透传**（不丢数据）。
 *
 * ⚠️ 港股 / 美股的**前缀规则不统一**（`rt_hk` / `hk` / `us` / `gb_$`…），
 * 且后端 `search` 返回的也是带前缀格式 ⇒
 * **请求侧优先直接透传后端给过的原始代码**（见 `codeMap`），
 * 实在拿不到时才按规则猜。
 */
import type { MarketKey } from '../types/market';

/* ------------------------------------------------------------------ *
 * 指数代码映射（后端 ↔ 前端）
 * ------------------------------------------------------------------ */

/** 后端指数代码 → 前端指数代码 */
const IDX_BACK2FRONT: Record<string, string> = {
  sh000001: 'SH',
  sz399001: 'SZ',
  sz399006: 'CYB',
  sh000688: 'KC50',
  sh000300: 'HS300',
  rt_hkHSI: 'HSI',
  rt_hkHSTECH: 'HSTECH',
  rt_hkHSCEI: 'HSCEI',
  HSI2611: 'HSIF',
  hf_YM: 'DJI',
  'gb_$ixic': 'IXIC',
  'gb_$inx': 'SPX',
};

/**
 * ⚠️ **后端指数清单的「纯前端代码」**（2026-11-12 实测）。
 *
 * 后端 `/market/indices` 返回的**就是纯代码**：
 * `SH / SZ / CYB / KC50 / 000300 / HSI / HSTECH / HSCEI / HSI2611 / YM / IXIC / SPX`
 *
 * ⚠️ **关键**：成分股接口 `/market/indices/{code}/constituents`
 *    只接受**纯代码**（`SH` / `IXIC` / `SPX` / `CYB` / `KC50` / `HSTECH` …），
 *    传 `gb_$ixic` / `gb_$inx` 会返回**指数行情列表**（不是成分股！）⇒
 *    前端拿到 `{code,name,mkt,p,prev,d}`（无 `c`/`w`）⇒ 渲染 `w.toFixed()` 抛异常 ⇒ **闪退**。
 *
 * ⇒ 成分股请求**必须用纯代码**。
 */
export const BACK_IDX_CODES = [
  'SH',
  'SZ',
  'CYB',
  'KC50',
  '000300',
  'HSI',
  'HSTECH',
  'HSCEI',
  'HSI2611',
  'YM',
  'IXIC',
  'SPX',
] as const;

/**
 * ⚠️ **指数代码全集**（2026-11-12）。
 *
 * ## 为什么需要
 *
 * 后端 `/market/quotes` 返回的行情项**不带 `idx` 标记**
 * （只有 `code / name / mkt / p / prev / d`）⇒
 * 若直接当个股处理，`SH` / `SZ` / `CYB` / `KC50` / `HSI` / `HSI2611` / `YM` …
 * 会被混进**交易大厅 / 榜单 / 选股器 / 搜索建议**的个股清单里。
 *
 * ⇒ 用「后端指数清单（`/market/indices`）+ 已知别名」构成全集，
 *    在接口层就给指数打上 `idx: true`。
 */
export const INDEX_FRONT_CODES = new Set<string>([
  'SH',
  'SZ',
  'CYB',
  'KC50',
  'HS300',
  'HSI',
  'HSTECH',
  'HSCEI',
  'HSIF',
  'DJI',
  'IXIC',
  'SPX',
]);

/** 判断前端纯代码是否「是指数」 */
export function isIndexCode(frontCode: string): boolean {
  if (!frontCode) return false;
  if (INDEX_FRONT_CODES.has(frontCode)) return true;
  // `000300` / `HSI2611` 等后端原样代码
  return (BACK_IDX_CODES as readonly string[]).includes(frontCode);
}

/** 前端纯代码 → 后端纯代码（成分股接口用） */
const IDX_FRONT2BACK: Record<string, string> = Object.fromEntries(
  Object.entries(IDX_BACK2FRONT).map(([k, v]) => [v, k]),
);

/** 前端指数别名（原型里可能出现的历史写法） */
const IDX_ALIAS: Record<string, string> = {
  SH000001: 'SH',
  SZ399001: 'SZ',
  CYB: 'CYB',
  HS300: 'HS300',
  DJI: 'DJI',
  IXIC: 'IXIC',
  SPX: 'SPX',
};

/**
 * ⭐⭐⭐ **2026-11-30 P0（方案 B）** —— 查询「**后端指数码 → 前端指数码**」。
 *
 * ## 为什么需要
 *
 * WS 推送里指数的 `s` 是**后端码**（`sh000001` / `rt_hkHSI` / `gb_$ixic`）
 * ⇒ 前端要把推送映射到对应的指数卡（`SH` / `HSI` / `IXIC`）
 * ⇒ 需要一张**权威**的「后端码 → 前端码」查询表。
 *
 * ⚠️ **包含 `IDX_BACK2FRONT_ONLY`**（`YM` → `DJI` / `000300` → `HS300`）
 *    ⇒ 因为后端 `/market/indices` 返回的就是这些**裸码**。
 *
 * @param backCode 后端指数码（`sh000001` / `YM` / `000300`）
 * @returns 前端指数码；非指数返回 `undefined`
 */
export function indexFrontOf(backCode: string): string | undefined {
  if (!backCode) return undefined;
  const direct = back2front.get(backCode);
  if (direct && isIndexCode(direct)) return direct;
  const idx = IDX_BACK2FRONT[backCode] ?? IDX_BACK2FRONT_ONLY[backCode];
  if (idx) return idx;
  /** `SH000001` 这类别名 */
  const alias = IDX_ALIAS[backCode];
  if (alias) return alias;
  return undefined;
}

/**
 * ⭐⭐⭐ **2026-11-30 P0（方案 B）** —— 「指数后端码」的**规范形态**。
 *
 * ## 为什么需要（**关键**）
 *
 * 同一个指数，**不同来源给的码不一样**：
 *
 * | 指数 | WS 推送（`s`） | 老后端 HTTP `/market/indices` | 前端纯码 |
 * |---|---|---|---|
 * | 道琼斯 | `hf_YM` | `YM` | `DJI` |
 * | 沪深300 | `sh000300` | `000300` | `HS300` |
 * | 上证指数 | `sh000001` | `sh000001` | `SH` |
 *
 * ⇒ `indexPrices` 用**后端码**做键 ⇒ 若不规范化
 * ⇒ HTTP 写 `indexPrices['YM']`、推送写 `indexPrices['hf_YM']`
 * ⇒ **两张不同的表项** ⇒ 读的时候只能命中其中一个
 * ⇒ 表现为「推送来了也不动」或「推送来了又跳回去」。
 *
 * ⇒ **统一到「WS 形态」**（`IDX_BACK2FRONT` 的键）⇒ 两边写同一格。
 */
const IDX_BACK_CANON: Record<string, string> = {
  /** 老后端裸码 → WS 形态 */
  YM: 'hf_YM',
  '000300': 'sh000300',
  '001300': 'sh000300',
  SH000001: 'sh000001',
  SZ399001: 'sz399001',
  SZ399006: 'sz399006',
  SH000300: 'sh000300',
  SH000688: 'sh000688',
  HKHSI: 'rt_hkHSI',
  HKHSTECH: 'rt_hkHSTECH',
  HKHSCEI: 'rt_hkHSCEI',
  IXIC: 'gb_$ixic',
  INX: 'gb_$inx',
  SPX: 'gb_$inx',
  DJI: 'hf_YM',
};

/**
 * ⭐⭐⭐ **2026-11-30 P0（方案 B）** —— 把任意形态的指数后端码**规范化**。
 *
 * ⚠️ **不是指数时原样返回**（不改个股码）。
 *
 * @param backCode 任意形态的后端码（`YM` / `hf_YM` / `sh000001` …）
 * @returns 规范形态（WS 推送用的形态）
 */
export function canonicalIndexBack(backCode: string): string {
  if (!backCode) return backCode;
  const direct = IDX_BACK_CANON[backCode];
  if (direct) return direct;
  /** 已是权威表里的键（`sh000001` / `rt_hkHSI` / `gb_$ixic` …）⇒ 原样 */
  if (IDX_BACK2FRONT[backCode]) return backCode;
  /** 大小写不敏感再试一次 */
  const upper = backCode.toUpperCase();
  const alt = IDX_BACK_CANON[upper];
  if (alt) return alt;
  return backCode;
}

/**
 * ⭐⭐⭐ **2026-11-28** —— 指数**中文名**固定表。
 *
 * ## 为什么前端也要写一份
 *
 * 用户要求「指数不管美股港股，不要英文简写，都写中文」。
 *
 * ⚠️ 上游（新浪 `hq.sinajs.cn`）对港股指数返回的 `name` 就是**英文代码本身**
 * （`rt_hkHSI` → `HSI` / `rt_hkHSTECH` → `HSTECH` / `rt_hkHSCEI` → `HSCEI`）
 * ⇒ 页面上的指数卡显示「HSI / HSTECH / HSCEI」⇒ 用户看不懂。
 *
 * 后端 `collector/index_crawler.py` 已有 `INDEX_CN_NAME`（同一份口径），
 * 但**服务器部署前**前端也必须显示中文 ⇒ 这里做**前端兜底 + 校正**。
 *
 * ⚠️ 两份表**必须保持一致**（后端那份是权威，前端这份是立即生效的兜底）。
 */
export const INDEX_CN_NAME: Record<string, string> = {
  /* A 股 */
  SH: '上证指数',
  SZ: '深证成指',
  CYB: '创业板指',
  KC50: '科创50',
  HS300: '沪深300',
  '000300': '沪深300',
  /* 港股 */
  HSI: '恒生指数',
  HSTECH: '恒生科技指数',
  HSCEI: '国企指数',
  HSIF: '恒生指数期货',
  /* 美股 */
  DJI: '道琼斯指数',
  YM: '道琼斯指数',
  IXIC: '纳斯达克指数',
  SPX: '标普500指数',
  /* 后端带市场前缀的原始码（同一份数据源） */
  sh000001: '上证指数',
  sh000300: '沪深300',
  sh000688: '科创50',
  sz399001: '深证成指',
  sz399006: '创业板指',
  rt_hkHSI: '恒生指数',
  rt_hkHSTECH: '恒生科技指数',
  rt_hkHSCEI: '国企指数',
  hf_YM: '道琼斯指数',
  'gb_$ixic': '纳斯达克指数',
  'gb_$inx': '标普500指数',
};

/**
 * 把后端返回的指数名**校正成中文**。
 *
 * ⚠️ 只在「后端返回的名字是英文简写 / 空」时覆盖 ——
 *    后端已返回中文（`上证指数`）时保持不变。
 *
 * @param code 指数代码（前端纯码 `HSI` 或后端原始码 `rt_hkHSI` 都认）
 * @param name 后端返回的名字（可能是 `HSI` / `恒生指数` / 空）
 * @returns 中文名（找不到映射 ⇒ 原样返回 `name`）
 */
export function toIndexCnName(code: string, name?: string): string {
  const n = (name ?? '').trim();
  const mapped = INDEX_CN_NAME[code];
  if (!mapped) return n;
  /**
   * ⚠️ 后端名已经是中文 ⇒ 不动（避免覆盖后端更精确的名字，如「沪深300」）。
   */
  if (/[\u4e00-\u9fa5]/.test(n)) return n;
  return mapped;
}

/**
 * ⚠️ **只做「后端 → 前端」方向的映射**（2026-11-12 实测）。
 *
 * 后端 `/market/indices` 返回 `YM`（道琼斯）和 `000300`（沪深300），
 * 而前端静态表用的是 `DJI` / `HS300`
 * ⇒ 必须归一化，否则指数卡查不到行情（`QUOTES['YM']` 为空）。
 *
 * ⚠️ **不能进 `IDX_BACK2FRONT`** —— 那个表会**反向**生成 `front2back`
 *    （`YM` 会把 `DJI` 的后端码覆盖成 `YM`，而 K 线接口只认 `hf_YM`）。
 */
const IDX_BACK2FRONT_ONLY: Record<string, string> = {
  YM: 'DJI',
  '000300': 'HS300',
};

/* ------------------------------------------------------------------ *
 * 代码映射表（运行时累积）
 * ------------------------------------------------------------------ */

/** 后端原始代码 → 前端纯代码 */
const back2front = new Map<string, string>(
  Object.entries({ ...IDX_BACK2FRONT, ...IDX_BACK2FRONT_ONLY }),
);
/** 前端纯代码 → 后端原始代码 */
const front2back = new Map<string, string>(Object.entries(IDX_FRONT2BACK));

/**
 * ⭐⭐⭐ **2026-11-28 修复（P0）—— 「歧义代码」的映射**（**不能缓存！**）。
 *
 * ## 症状
 * 上证指数卡显示 **「做空标普 500 ETF - ProShares」**，价格在
 * `3606.49`（上证指数）与 `34.01`（ETF）之间**来回跳**。
 *
 * ## 根因
 * 美股 ETF 的 ticker 就是 **`SH`**（ProShares Short S&P 500 ETF），
 * 而 A 股指数纯代码**也是 `SH`**（上证指数）
 * ⇒ **裸大写代码 `SH` 是「歧义代码」** —— 它在不同接口里指不同的东西：
 *
 * | 来源 | `SH` 指的是 |
 * |---|---|
 * | `GET /market/quotes?market=US`（老后端） | 做空标普 500 ETF |
 * | `GET /market/indices` | 上证指数 |
 *
 * ⚠️⚠️ **BUG（本次修复的真凶）**：
 *   `back2front` / `front2back` 是**模块级缓存**，
 *   而 `toFront()` **先查缓存** ⇒
 *   **只要 ETF 先到过一次**（`SH → us_sh` 被缓存），
 *   之后**所有** `SH`（包括上证指数！）都会被解析成 `us_sh`
 *   ⇒ 上证指数卡**永远**显示 ETF ⇒ 而且**每次冷启动的顺序不同 ⇒ 表现为「跳来跳去」**！
 *
 * ## 修法
 * **歧义代码（裸大写 + 命中指数代码全集）** ⇒ **一律不进缓存**，
 * 每次都交给 `toFrontDisambiguated()` **按名字**现场判定。
 *
 * ⚠️ 同时要**清掉**已经污染的缓存项（`back2front['SH']` / `front2back['us_sh']`）。
 */
const AMBIGUOUS_BACK_CODES = new Set<string>([
  ...INDEX_FRONT_CODES,
  ...(BACK_IDX_CODES as readonly string[]),
]);

/**
 * 判断某个后端代码是不是「歧义代码」（裸大写且与指数代码同名）。
 *
 * - `SH` / `SZ` / `CYB` / `HSI` / `SPX` … ⇒ **是**（中港美都可能是 ETF ticker）
 * - `sh000001` / `gb_sh` / `usSH` / `AAPL` ⇒ **不是**（本来就唯一）
 */
function isAmbiguousBackCode(backCode: string): boolean {
  if (!backCode) return false;
  /** 必须是「裸大写」形态（带前缀的一律唯一） */
  if (!/^[A-Z][A-Z0-9.\-]{0,9}$/.test(backCode)) return false;
  return AMBIGUOUS_BACK_CODES.has(backCode);
}

/**
 * 记录一次「后端代码 ↔ 前端代码」的对应关系。
 *
 * 后端对同一只票在不同接口可能返回不同格式（如 `sh600519` / `600519`），
 * 接入时累积映射，后续统一按首次见到的格式走。
 *
 * ⚠️ **歧义代码（`SH` 等）不写缓存**（见上方说明）——
 *    否则 ETF 先到一次就会永久污染上证指数。
 */
export function rememberCode(backCode: string, frontCode?: string): void {
  if (!backCode) return;
  const front = frontCode ?? guessFront(backCode);
  if (!front) return;
  /** ⚠️ **歧义代码 ⇒ 不进缓存**（每次按名字现场判定） */
  if (isAmbiguousBackCode(backCode)) {
    back2front.delete(backCode);
    if (front2back.get(front) === backCode) front2back.delete(front);
    return;
  }
  back2front.set(backCode, front);
  if (!front2back.has(front)) front2back.set(front, backCode);
}

/* ------------------------------------------------------------------ *
 * 后端 → 前端
 * ------------------------------------------------------------------ */

/** 猜测后端代码对应的前端纯代码 */
function guessFront(code: string): string | null {
  if (!code) return null;
  // 已在映射表
  const known = back2front.get(code);
  if (known) return known;
  /**
   * ⚠️ **美股个股**：后端返回 `gb_aapl` / `gb_nvda` / `gb_brk.a` …
   *    （2026-11-12 实测 `/market/quotes?market=US` 就是这个格式）。
   *    ⇒ 去掉 `gb_` 前缀并转大写 ⇒ `AAPL` / `NVDA` / `BRK.A`。
   *
   * ⚠️ 之前的实现会漏掉这个格式 ⇒ 后端行情写进了 `QUOTES['gb_aapl']`，
   *    而页面查的是 `QUOTES['AAPL']` ⇒ **美股详情页一直显示静态假价**。
   *
   * ⚠️ **不能吞掉指数**：`gb_$ixic` / `gb_$inx` 里 `$` 后面是指数代号，
   *    已由上面的 `back2front` 映射表覆盖（`IXIC` / `SPX`），
   *    这里用「不允许 `$`」的正则把指数挡在外面。
   *
   * ⚠️⚠️⚠️ **2026-11-28 修复（P0）——「串台」：美股 ETF 覆盖了 A 股指数**。
   *
   * ## 症状
   * 上证指数卡片显示 **「做空标普 500 ETF - ProShares」**，价格 `34.01`
   * （真实上证指数应是 `3606.49`）。
   *
   * ## 根因
   * 美股 ETF 的 ticker 是 **`SH`**（ProShares Short S&P 500 ETF）⇒ 后端代码
   * `gb_sh` ⇒ 旧实现 `gb[1].toUpperCase()` = **`SH`**
   * ⇒ **与 A 股指数代码 `SH`（上证指数）正面冲突** ⇒
   *   `QUOTES['SH']` 被后写入的 ETF 行情**覆盖** ⇒ 串台。
   *
   * ## 修法
   * 若 `gb_` 去掉前缀后的大写代码**命中 `INDEX_FRONT_CODES`**
   * （`SH` / `SZ` / `CYB` / `KC50` / `HS300` / `HSI` / `HSTECH` / `HSCEI` /
   *   `HSIF` / `DJI` / `IXIC` / `SPX`）
   * ⇒ **不能**映射成该指数代码 ⇒ 保留带前缀的**唯一**代码
   *   （`gb_sh`），避免覆盖指数行情。
   */
  const gb = /^gb_([A-Za-z][A-Za-z.\-]{0,9})$/.exec(code);
  if (gb) {
    const ticker = gb[1].toUpperCase();
    /** ⚠️ 与指数代码冲突 ⇒ 不映射成指数代码（否则覆盖指数行情） */
    if (INDEX_FRONT_CODES.has(ticker) || (BACK_IDX_CODES as readonly string[]).includes(ticker)) {
      return code.toLowerCase();
    }
    return ticker;
  }

  // 纯数字 A 股：`sh600519` / `sz000858` → `600519`
  const m = /^(?:sh|sz|bj)\d{6}$/i.exec(code);
  if (m) return code.slice(2).toLowerCase();

  // 美股：`usAAPL` / `AAPL` → `AAPL`
  const us = /^(?:us)?([A-Z][A-Z.\-]{0,9})$/i.exec(code);
  if (us && !code.includes('_') && !code.startsWith('hk') && !code.startsWith('rt_')) {
    const ticker = us[1].toUpperCase();
    const hasUsPrefix = /^us[A-Z]/i.test(code);
    /**
     * 2026-11-28 fix (P0): US ETF overwriting CN index `SH`.
     *
     * Symptom: the SSE Index card shows "Short S&P 500 ETF - ProShares" and
     * the price flips between 3606.49 (index) and 34.01 (ETF).
     *
     * Root cause: the US ETF ticker IS `SH` (ProShares Short S&P 500 ETF).
     * Two backend code shapes collide with the A-share index code `SH`:
     *   - `usSH`  -> old backend (api.hoor8.cn) Tencent-style code
     *   - `SH`    -> old backend bare uppercase US code
     *
     * Fix (two cases):
     *   1. has `us` prefix -> definitely US -> use unique code `us_sh`
     *   2. bare uppercase -> CANNOT tell from the code alone
     *      (`/market/indices` also returns bare `SH` for the SSE Index)
     *      -> keep as-is, let `toFrontDisambiguated()` resolve it by NAME.
     *
     * WARNING: never rewrite a bare code to `us_sh` here, or the SSE Index
     * returned by `/market/indices` would become `us_sh` -> blank index card.
     */
    if (
      (INDEX_FRONT_CODES.has(ticker) || (BACK_IDX_CODES as readonly string[]).includes(ticker)) &&
      hasUsPrefix
    ) {
      return `us_${ticker.toLowerCase()}`;
    }
    return ticker;
  }
  // 港股：`hk00700` → `00700`
  const hk = /^hk(\d{4,5})$/i.exec(code);
  if (hk) return hk[1];

  return null;
}

/* ------------------------------------------------------------------ *
 * ⭐⭐⭐ **2026-11-28（P0）—— 「同码不同物」消歧**
 * ------------------------------------------------------------------ */

/**
 * 指数名关键词（命中 ⇒ 认为是指数）。
 *
 * ⚠️ 覆盖中 / 港 / 美三个市场的指数中文名
 *    （上证指数 / 深证成指 / 创业板指 / 沪深300 / 恒生指数 / 国企指数 /
 *     恒生科技指数 / 道琼斯指数 / 纳斯达克指数 / 标普500指数 …）。
 */
const INDEX_NAME_RE = /指数|上证|深证|创业板|科创|沪深|恒生|国企|道琼斯|纳斯达克|标普/;

/**
 * 美股 ETF 名特征（命中 ⇒ 认为是**美股标的**，不是指数）。
 *
 * ⚠️ **做空标普500 ETF（ProShares）** 的名字就落在这一类。
 */
const US_ETF_NAME_RE = /ETF|ProShares|Direxion|InvTrac|Ladder/i;

/**
 * ⭐⭐⭐ **后端代码 → 前端纯代码（**带消歧**）**。
 *
 * ## 为什么需要
 *
 * 老后端（`api.hoor8.cn`）的美股代码是**裸大写**：
 * `SH` = **做空标普 500 ETF - ProShares**，
 * 而 A 股指数的纯代码**也是 `SH`**（上证指数）
 * ⇒ **同一个字符串 `SH` 有两种完全不同的含义** ⇒ 行情互相覆盖
 * ⇒ 上证指数卡显示 ETF 名 + ETF 价，且在两个值之间**来回跳**。
 *
 * ## 消歧规则
 *
 * 1. 代码**带前缀**（`gb_sh` / `sh000001` / `usSH`）⇒ 本来就唯一 ⇒ 直接用；
 * 2. 代码**裸大写**且命中指数代码全集 ⇒ 看**名字**：
 *    - 名字是**指数名**（`上证指数` …）⇒ 保留为指数代码；
 *    - 名字是**美股 ETF 名**（`做空标普 500 ETF - ProShares` …）
 *      ⇒ 换成唯一代码 **`us_sh`**（与 `usSH → us_sh` 一致）。
 *
 * @param backCode 后端代码
 * @param name     后端返回的名称（**关键** —— 没有名字就无法消歧）
 */
export function toFrontDisambiguated(backCode: string, name?: string): string {
  const n = (name ?? '').trim();
  /**
   * ⚠️⚠️⚠️ **2026-11-28（P0）—— 歧义代码走「独立分支」**。
   *
   * ## 为什么不能直接 `toFront(backCode)`
   *
   * `toFront()` 会查 `back2front` 缓存 ⇒ 若 ETF 先到过一次
   * （`SH → us_sh` 被缓存）⇒ 之后**所有** `SH`（含上证指数）都变成 `us_sh`
   * ⇒ 上证指数卡**永远**显示 ETF ⇒ 表现为「跳来跳去」。
   *
   * ⇒ 歧义代码**完全绕开缓存**，只按「代码 + 名字」现场判定。
   */
  if (isAmbiguousBackCode(backCode)) {
    /** 名字证明它是 ETF ⇒ 用唯一代码 `us_sh` */
    if (n && US_ETF_NAME_RE.test(n)) return `us_${backCode.toLowerCase()}`;
    /** 名字证明它是指数（或没有名字）⇒ 保留指数代码 */
    return backCode;
  }
  const front = toFront(backCode);
  if (!n) return front;
  /**
   * ⚠️ 只有「裸大写代码」才可能是歧义代码。
   * 带前缀的（`gb_sh` / `sh000001` / `usSH`）本身就是唯一的。
   */
  if (!/^[A-Z][A-Z0-9.\-]{0,9}$/.test(backCode)) return front;
  /** 不是指数代码 ⇒ 没有歧义 */
  if (!isIndexCode(front)) return front;
  /**
   * ⚠️⚠️⚠️ **顺序很重要**：先判 ETF，再判指数！
   *
   * ⚠️「做空标普 500 ETF - ProShares」这个名字里**同时含**
   *    「标普」（⇒ 命中 `INDEX_NAME_RE`）和「ETF」（⇒ 命中 `US_ETF_NAME_RE`）
   * ⇒ 若先判指数 ⇒ 会误判成指数 ⇒ **串台照旧**！
   */
  if (US_ETF_NAME_RE.test(n)) return `us_${front.toLowerCase()}`;
  /** 名字证明它是指数 ⇒ 保留 */
  if (INDEX_NAME_RE.test(n)) return front;
  return front;
}

/**
 * 后端代码 → 前端纯代码。
 *
 * 未知格式**原样返回**（宁可显示原始码，也不要空白）。
 *
 * ⚠️⚠️ **2026-11-28（P0）—— 歧义代码（`SH` 等）不查缓存**。
 *
 * `SH` 在不同接口里可能指「上证指数」也可能指「做空标普 500 ETF」
 * ⇒ 缓存一旦被 ETF 污染，指数就会**永久**被顶掉
 * ⇒ 歧义代码**一律现场判定**（见 `toFrontDisambiguated`）。
 */
export function toFront(backCode: string): string {
  if (!backCode) return backCode;
  /** ⚠️ 歧义代码 ⇒ 跳过缓存，走「按名字消歧」的路径 */
  if (isAmbiguousBackCode(backCode)) {
    /** 名字未知时 ⇒ 默认按**指数**处理（`SH` ⇒ 上证指数） */
    return guessFront(backCode) ?? backCode;
  }
  const known = back2front.get(backCode);
  if (known) return known;
  const guess = guessFront(backCode);
  if (guess) {
    back2front.set(backCode, guess);
    if (!front2back.has(guess)) front2back.set(guess, backCode);
    return guess;
  }
  return backCode;
}

/** 批量转换 */
export function toFrontList(codes: string[]): string[] {
  return codes.map(toFront);
}

/* ------------------------------------------------------------------ *
 * 前端 → 后端
 * ------------------------------------------------------------------ */

/** 猜测前端纯代码对应的后端代码 */
function guessBack(frontCode: string, market?: MarketKey): string {
  if (!frontCode) return frontCode;

  const known = front2back.get(frontCode);
  if (known) return known;

  // 指数别名
  const alias = IDX_ALIAS[frontCode];
  if (alias) return alias;

  // A 股 6 位数字
  if (/^\d{6}$/.test(frontCode)) {
    /**
     * ⚠️ **2026-11-28 修复（P1）** —— **北交所（`bj`）代码前缀判断错了**。
     *
     * ## 症状
     * 北交所个股（`920298` / `920799` / `920092` …）的 **K 线永远是空的**
     * （详情页显示「暂无该周期 K 线数据」），但行情/盘口都有。
     *
     * ## 根因
     * 旧规则只有「`6`/`9` 开头 → 沪市，其余 → 深市」⇒ `920298` 落到深市
     * ⇒ 拼成 **`sh920298`** ⇒ 后端查不到（北交所实际是 **`bj920298`**）。
     *
     * 实测：`sh920298` → 0 根；`bj920298` → 2 根 ✅。
     *
     * ## 正确规则（北交所代码段）
     * - `920xxx` —— 北交所**新代码段**（2024 年起，含原新三板精选层转板）
     * - `43xxxx` / `83xxxx` / `87xxxx` / `88xxxx` —— 北交所**存量代码段**
     *
     * ⚠️ **`9` 开头不能一律当沪市** —— `9xxxxx` 里既有沪市（`900xxx` B 股）
     *    也有北交所（`920xxx`）。⇒ 按**具体代码段**区分。
     */
    if (/^92/.test(frontCode)) return `bj${frontCode}`;
    if (/^(?:43|83|87|88)/.test(frontCode)) return `bj${frontCode}`;
    // `6` 开头 → 沪市，`9` 开头（900xxx B 股）→ 沪市，其余 → 深市
    const sh = /^[69]/.test(frontCode);
    return `${sh ? 'sh' : 'sz'}${frontCode}`;
  }
  // 港股 4~5 位数字
  if (/^\d{4,5}$/.test(frontCode)) return `hk${frontCode.padStart(5, '0')}`;
  /**
   * ⚠️ **美股** —— 后端只认 **`gb_` 前缀**（2026-11-12 实测）：
   *   `gb_aapl` → 有数据；`usAAPL` / `AAPL` → `40400 无数据`。
   *
   * ⚠️ **2026-11-12 修复（P0）** —— 后端返回的**规范格式是全小写** `gb_aapl`
   *   （实测 `/market/quotes?market=US` 返回的就是 `gb_aapl` / `gb_msft` …）。
   *   原实现返回**大写** `gb_AAPL` ⇒
   *     · HTTP 接口容忍大小写（`/market/quotes?codes=gb_AAPL` 有数据），所以没暴露；
   *     · 但 **Socket `/user/sub` 严格区分大小写** ⇒
   *       实测 `gb_aapl` → `subscribed:true`；`gb_AAPL` → `invalid:["gb_AAPL"]`
   *       ⇒ **美股行情推送全部订阅失败**。
   *   ⇒ 这里统一输出**小写**，与后端规范格式一致。
   */
  if (/^[A-Z][A-Z.\-]{0,9}$/i.test(frontCode)) return `gb_${frontCode.toLowerCase()}`;

  return frontCode;
}

/**
 * 前端纯代码 → 后端代码。
 *
 * @param frontCode 前端代码（`600519` / `HSI` / `AAPL`）
 * @param market 已知市场时优先用市场推断（A 股沪/深市无法从代码判断，必须给市场）
 */
export function toBack(frontCode: string, market?: MarketKey): string {
  if (!frontCode) return frontCode;

  /**
   * ⚠️⚠️ **2026-11-28（P0）—— 指数代码优先查「指数映射表」**。
   *
   * `front2back` 缓存里可能有 `SH → SH`（老后端 ETF 形态）
   * ⇒ 会让上证指数的 K 线请求打到 ETF 上 ⇒ **指数 K 线空白**。
   *
   * ⇒ 指数前端代码（`SH` / `SZ` / `HSI` / `SPX` …）**一律走 `IDX_FRONT2BACK`**
   *    （`SH → sh000001`），**不查运行时缓存**。
   */
  if (isIndexCode(frontCode)) {
    const idx = IDX_FRONT2BACK[frontCode];
    if (idx) return idx;
    /** `YM` → `hf_YM` 之类的「仅后向」映射 */
    const only = IDX_BACK2FRONT_ONLY[frontCode];
    if (only) return only;
  }

  const known = front2back.get(frontCode);
  if (known) return known;

  // 已经带后端前缀（`sh600519`）→ 原样
  if (/^(?:sh|sz|bj|us|hk|rt_hk|hf_|gb_\$)/i.test(frontCode)) return frontCode;

  // 指数
  const idx = IDX_FRONT2BACK[frontCode];
  if (idx) return idx;

  const guess = guessBack(frontCode, market);
  if (guess !== frontCode) {
    front2back.set(frontCode, guess);
  }
  return guess;
}

/**
 * 按市场批量转换（已知市场的代码更准）。
 */
export function toBackList(
  items: { code: string; mkt?: MarketKey }[],
): string[] {
  return items.map((i) => toBack(i.code, i.mkt));
}

/* ------------------------------------------------------------------ *
 * 交易所代码
 * ------------------------------------------------------------------ */

/**
 * 后端交易所代码 → 前端展示用（`SSE` → `SH`）。
 *
 * 前端 `Quote.exch` 展示在行情标签上，原型用的是 `SH / SZ / HK / US`。
 */
export function exchToFront(back?: string): string | undefined {
  if (!back) return undefined;
  const map: Record<string, string> = {
    SSE: 'SH',
    SZSE: 'SZ',
    BSE: 'BJ',
    HKEX: 'HK',
    NYSE: 'US',
    NASDAQ: 'US',
    AMEX: 'US',
  };
  return map[back.toUpperCase()] ?? back;
}

/**
 * 按市场与代码推断交易所（后端返回空时兜底）。
 */
export function guessExch(code: string, mkt?: MarketKey): string | undefined {
  const c = code.toLowerCase();
  if (c.startsWith('sh')) return 'SH';
  if (c.startsWith('sz')) return 'SZ';
  if (c.startsWith('bj')) return 'BJ';
  if (c.startsWith('hk') || c.startsWith('rt_hk')) return 'HK';
  if (c.startsWith('us') || c.startsWith('gb_$') || c.startsWith('hf_')) return 'US';
  return mkt === 'CN' ? 'SH' : mkt === 'HK' ? 'HK' : mkt === 'US' ? 'US' : undefined;
}
