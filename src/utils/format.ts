/** 数值格式化工具 */

/**
 * ⚠️ **时间戳单位归一 + 异常值剔除** —— 后端时间戳字段有三种单位 / 两种异常值：
 *
 * - `1794418720`（10 位，秒）→ `× 1000`
 * - `1794418720000`（13 位，毫秒）→ 原样
 * - `2026000`（= 年份 × 1000）→ ⚠️ **后端缺陷**（见
 *   `docs/后端接口缺陷清单-E2E实测-2026-11-13.md` B-13）→ 判为无效 → `0`
 * - `2026`（纯年份）→ ⚠️ 同上 → 判为无效 → `0`
 *
 * ⚠️ **为什么必须在前端兜底**：
 *   后端 `/news/live` 的 `ts`、`/news/list` 的 `publishAt`、`/user/watchlist` 的 `addedAt`、
 *   `/config/placements/my` 的 `subscribedAt` / `auditAt` **全是 `2026000` / `2026`**。
 *   若直接 `new Date(2026000 * 1000)` ⇒ 渲染成 **1970-01-24 10:46:40**。
 *   ⇒ 前端统一识别并返回 `0`，由各渲染函数显示 `--`（而不是假时间）。
 *
 * ⚠️ 判定「年份×1000」的特征：落在 `[1970000, 2100000]` 且末三位为 `000`。
 *   （真实秒级时间戳最小 `1e9`＝2001-09-09，毫秒级最小 `1e12`，不会误伤。）
 */
export function toMs(ts: number): number {
  if (!Number.isFinite(ts) || ts <= 0) return 0;

  // ⚠️ 年份×1000（如 2026000）或纯年份（如 2026）⇒ 后端异常值，判为无效
  if (ts < 1e9) {
    if (ts % 1000 === 0 && ts >= 1970000 && ts <= 2100000) return 0; // 2026000
    if (ts >= 1970 && ts <= 2100) return 0; // 纯年份 2026
  }

  return ts < 1e11 ? ts * 1000 : ts;
}

/**
 * 时间戳是否可用于展示。
 *
 * ⚠️ 后端缺陷值（见 `toMs`）会返回 `false` ⇒ 调用方应显示 `--` 而非 1970 年。
 */
export function hasValidTs(ts: number): boolean {
  return toMs(ts) > 0;
}

/** 固定小数位（不足补零） */
export function fx(n: number, d = 2): string {
  if (!Number.isFinite(n)) return '0.00';
  return n.toFixed(d);
}

/** 带千分位的金额显示：两位小数 */
export function fmtMoney(n: number, d = 2): string {
  if (!Number.isFinite(n)) return '0.00';
  return n.toLocaleString('en-US', {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  });
}

/** 带千分位且按量级省略（用于大额资产） */
export function fmtCompact(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const abs = Math.abs(n);
  if (abs >= 1e8) return `${(n / 1e8).toFixed(2)}亿`;
  if (abs >= 1e4) return `${(n / 1e4).toFixed(2)}万`;
  return fmtMoney(n, 2);
}

/** 正负号 */
export function sign(n: number): string {
  return n > 0 ? '+' : '';
}

/** 涨跌额文本，如 +46.59 */
export function fmtChange(n: number, d = 2): string {
  return `${sign(n)}${fx(n, d)}`;
}

/** 涨跌幅文本，如 +1.27% */
export function fmtPercent(n: number, d = 2): string {
  return `${sign(n)}${fx(n, d)}%`;
}

/**
 * 涨跌方向。
 * @returns 'up' | 'down' | 'flat'
 */
export function direction(n: number): 'up' | 'down' | 'flat' {
  if (n > 0.00001) return 'up';
  if (n < -0.00001) return 'down';
  return 'flat';
}

/** 由行情计算涨跌幅百分比 */
export function changePercent(prev: number, p: number): number {
  if (!prev) return 0;
  return ((p - prev) / prev) * 100;
}

/** 价格小数位：港股/美股按整数或两位处理 */
export function priceDecimals(code: string): number {
  return 2;
}

/** 数量格式化（股） */
export function fmtQty(n: number): string {
  return n.toLocaleString('en-US');
}

/** 成交量格式化：5474000 → 547.4万 */
export function fmtVolume(n: number): string {
  if (!Number.isFinite(n)) return '-';
  const abs = Math.abs(n);
  if (abs >= 1e8) return `${(n / 1e8).toFixed(2)}亿`;
  if (abs >= 1e4) return `${(n / 1e4).toFixed(1)}万`;
  return n.toLocaleString('en-US');
}

/** 百分比（不带正负号） */
export function pct(n: number, d = 2): string {
  return `${fx(n, d)}%`;
}
