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
 * 记录一次「后端代码 ↔ 前端代码」的对应关系。
 *
 * 后端对同一只票在不同接口可能返回不同格式（如 `sh600519` / `600519`），
 * 接入时累积映射，后续统一按首次见到的格式走。
 */
export function rememberCode(backCode: string, frontCode?: string): void {
  if (!backCode) return;
  const front = frontCode ?? guessFront(backCode);
  if (!front) return;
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
    return us[1].toUpperCase();
  }
  // 港股：`hk00700` → `00700`
  const hk = /^hk(\d{4,5})$/i.exec(code);
  if (hk) return hk[1];

  return null;
}

/**
 * 后端代码 → 前端纯代码。
 *
 * 未知格式**原样返回**（宁可显示原始码，也不要空白）。
 */
export function toFront(backCode: string): string {
  if (!backCode) return backCode;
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
