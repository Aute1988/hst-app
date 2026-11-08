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

/** 前端指数代码 → 后端指数代码 */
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

/* ------------------------------------------------------------------ *
 * 代码映射表（运行时累积）
 * ------------------------------------------------------------------ */

/** 后端原始代码 → 前端纯代码 */
const back2front = new Map<string, string>(Object.entries(IDX_BACK2FRONT));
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
    // 6/9 开头 → 沪市，其余 → 深市
    const sh = /^[69]/.test(frontCode);
    return `${sh ? 'sh' : 'sz'}${frontCode}`;
  }
  // 港股 4~5 位数字
  if (/^\d{4,5}$/.test(frontCode)) return `hk${frontCode.padStart(5, '0')}`;
  // 美股字母
  if (/^[A-Z][A-Z.\-]{0,9}$/i.test(frontCode)) return `us${frontCode.toUpperCase()}`;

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
