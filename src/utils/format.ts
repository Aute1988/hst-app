/** 数值格式化工具 */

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
