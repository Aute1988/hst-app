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

/**
 * ⭐⭐ **2026-11-28** —— **小数位数（`d`）归一化**。
 *
 * ## 为什么需要
 *
 * `Quote.d` 的**契约是「小数位数」**（老后端 `/market/quotes` 恒为 `2`），
 * 前端到处用它做 `toFixed(q.d)`。
 *
 * ⚠️ 但**自建行情后端**（`data.vbkr.app`）第一版把 `d` 写成了**涨跌额**
 *   （`0.61` / `2640.0` / `176.14` …）⇒ `toFixed(2640)` 抛
 *   `RangeError: toFixed() digits argument must be between 0 and 100`
 *   ⇒ **整页被 ErrorBoundary 接管**（用户看到「页面加载失败」）。
 *
 * ## 处理
 *
 * 把「疑似小数位数」的非法值统一夹到 `[0, 20]`：
 * - `0 / 1 / 2 / 3`（整数且 ≤ 20）⇒ 原样保留（真正的位数）
 * - 其它（浮点 / 负数 / 超过 20）⇒ 视为**后端口径错误** ⇒ 落到 `fallback`
 *
 * ⇒ **前端不再因为后端一个字段的语义错误而整页崩掉**。
 *
 * @param d       后端返回的 `d`
 * @param fallback 兜底位数（默认 2）
 */
export function normalizeDigits(d: unknown, fallback = 2): number {
  if (typeof d !== 'number' || !Number.isFinite(d)) return fallback;
  if (!Number.isInteger(d)) return fallback;
  if (d < 0 || d > 20) return fallback;
  return d;
}

/** 固定小数位（不足补零） */
export function fx(n: number, d = 2): string {
  if (!Number.isFinite(n)) return '0.00';
  return n.toFixed(normalizeDigits(d));
}

/**
 * ⚠️ **2026-11-14 全接口实测新增** —— 价格「缺失」时显示 `--`。
 *
 * ## 实测背景
 *
 * `GET /market/quotes?market=US` 现在**所有 12 只美股个股**都返回：
 * ```
 * gb_aapl  p=0 prev=0 change=0 open=0 high=0 low=0 volume=0 amount=0 avg=0
 * ```
 * ⇒ `fx(0)` 会渲染成 `0.00`，看起来像「有报价但值为零」⇒ **误导**。
 * ⇒ 统一改成 `--`（与页面其它「后端未提供字段」的处理一致）。
 *
 * ⚠️ **注意**：指数 `YM / IXIC / SPX` 的 `p` 是**真实值**（52323 / 25136 / 7561），
 *    不受影响；只有个股 `p === 0` 才判定为「无报价」。
 */
export function fxOrDash(n: number, d = 2): string {
  if (!Number.isFinite(n) || n <= 0) return '--';
  return n.toFixed(normalizeDigits(d));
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

/**
 * ⚠️ **2026-11-13 新增** —— 计算涨跌额 / 涨跌幅。
 *
 * ## 后端字段口径（**2026-11-14 全接口实测取证**）
 *
 * 实测接口：`GET /market/quotes` / `/market/rank` / `/market/indices`
 *         `/market/sectors/{name}/detail` / `/market/kline`
 *
 * | 字段 | 口径 | 取证 |
 * |---|---|---|
 * | `/market/indices` 的 `change` | **涨跌幅 %** | 同条目另有 `change_price`（涨跌额）：`IXIC change=-0.91, change_price=-229.82`，而 `-229.82 / 25136.27 * 100 = -0.9143%` ⇒ `change` 必是 % |
 * | `/market/rank` 的 `change` | **涨跌幅 %** | 与「板块成分股 `change`」逐条比对，39/39 完全一致；而板块成分股 `change` 已由「成分股均值 == 板块 change」自证为 % |
 * | `/market/sectors` 的 `change` | **涨跌幅 %** | 11 个板块的 `change` 与其成分股 `change` 均值逐一吻合 |
 * | `/market/quotes` 的 `change` | **CN/HK = %；US 不可用** | 见下方「美股特例」 |
 *
 * ## ⚠️ 美股特例（US）—— `change` 与真实涨跌**完全对不上**
 *
 * 实测（同一时刻，`prev` 在 US 是**可信**的 ⇒ 真值可算）：
 * ```
 * gb_nvda  quotes.change = -4.86   真涨跌幅 = +0.082%   真涨跌额 = +0.135
 * gb_jnj  quotes.change = +1.01   真涨跌幅 = -0.039%   真涨跌额 = -0.110
 * ```
 * ⇒ 11/11 个美股标的的 `change` **既不等于 % 也不等于涨跌额**
 *   （与真% 差 0.16~4.99，与真额 差 0.10~5.00）⇒ **美股直接忽略 `change`**。
 *
 * ## 三级优先级
 *
 * 1. **`prev` 可信**（`prev !== 0 && prev !== p`）⇒ 直接自算 `p - prev`。
 *    —— 实测美股 `/market/rank.change`（= %）与自算值**精确吻合**
 *    （aapl -0.02 / nvda 0.08 / meta 0.02 …）⇒ 这条最准。
 * 2. **`prev` 坏了**（`p === prev`，CN/HK 后端把昨收写成最新价）
 *    但给了 `change`（= %）⇒ 反推昨收：`prev' = p / (1 + change/100)`，
 *    涨跌幅 = `change`（**直接就是 %**，无需再算）。
 *    —— 实测 A股反推昨收 **16/16** 落在 `[low, high]` 区间内，数值自洽。
 * 3. 都没有 ⇒ 平盘（0）
 *
 * ## ⚠️ 绝不能把 `change` 当「涨跌额」用
 *
 * 旧实现（2026-11-14 之前）把 `quotes.change` 当涨跌额 ⇒ CN/HK 反推出
 * `prev' = p - change` ⇒ 涨跌幅**偏差极大**（腾讯 `-0.76%` 实为 `-2.959%`；
 * 宁德时代 `-0.40%` 实为 `-0.96%`）。
 *
 * @param p      最新价
 * @param prev   昨收（后端值；CN/HK 不可信，US 可信）
 * @param change 后端 `change`（CN/HK = **涨跌幅 %**；US 不可用）
 */
export function calcChange(
  p: number,
  prev: number,
  change?: number,
): { change: number; pct: number } {
  /**
   * ① **昨收可信**（`prev !== 0 && prev !== p`）⇒ 直接自算。
   *
   * 这是最准的一条：实测美股 `/market/rank` 的 `change`（= 涨跌幅 %）
   * 与这里的自算值**精确吻合**（aapl -0.02 / msft 0 / nvda 0.08 …）。
   */
  if (prev && prev !== p) {
    const amt = p - prev;
    return { change: amt, pct: (amt / prev) * 100 };
  }

  /**
   * ② **昨收坏了**（`p === prev`）⇒ 用后端 `change`（= 涨跌幅 %）反推昨收。
   *
   * ⚠️ 后端 `change` 已是百分比 ⇒ 涨跌幅**直接取它**，不要二次换算。
   * 反推昨收仅用于内部校验（必须为正、且与 `p` 同量级）。
   */
  if (typeof change === 'number' && Number.isFinite(change) && change !== 0) {
    const prevGuess = p / (1 + change / 100);
    /**
     * 反推昨收合法性校验：
     * - `prevGuess > 0`（价格为正）
     * - `|prevGuess - p| / p < 50%`（单日涨跌不可能超 50%，
     *   用它挡住明显异常的 `change`）
     */
    const sane = prevGuess > 0 && p > 0 && Math.abs(prevGuess - p) / p < 0.5;
    if (sane) {
      return { change: prevGuess * (change / 100), pct: change };
    }
  }

  /** ③ 都没有 ⇒ 平盘 */
  return { change: 0, pct: 0 };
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
