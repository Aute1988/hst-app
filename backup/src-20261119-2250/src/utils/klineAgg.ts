/**
 * 分钟级 K 线聚合 —— 把后端的 **5 分钟粒度**数据聚合成 15/30/60/240 分钟 K 线
 *
 * ## ⚠️ **已停用（2026-11-16）**
 *
 * 后端**已上线原生分钟级周期**（实测 `http://159.75.129.77:89`）：
 *
 * ```
 * GET /market/kline?code=hk00700&period=min15  → 124 根（真 15 分钟 K 线）
 * GET /market/kline?code=hk00700&period=min30  →  69 根
 * GET /market/kline?code=hk00700&period=hour1  →  44 根
 * GET /market/kline?code=hk00700&period=hour4  →  15 根
 * ```
 *
 * ⇒ 前端**直接请求**原生周期，**不再需要聚合**
 *    （`components/KLineChart.tsx` 已移除 `aggregateMinutes` 调用）。
 *
 * ⚠️ 本文件**保留**作为历史参考 / 后端万一回退时的兜底。
 *
 * ## 为什么之前需要前端聚合（2026-11-14 实测）
 *
 * 后端 `GET /market/kline` 只认 5 种 period：
 *
 * ```
 * min       → 1 分钟粒度（但只给最近 300 根 ≈ 25 小时）
 * day       → 日 K
 * week      → 周 K
 * month     → 月 K
 * fiveDay   → **5 分钟粒度**（A股 48 根/日 × 5 日 = 240 根）
 * ```
 *
 * 实测传 `period=15m / 30m / 60m / 240m / 15min / hour / m15 …`
 * **全部回落到 `day`**（返回的是日 K，不是分钟 K）。
 * ⇒ 后端**没有**分钟级周期接口 ⇒ 必须前端聚合。
 *
 * ## 为什么不用 `min`（1 分钟）聚合
 *
 * `min` 只给最近 **300 根**（实测 A 股 ≈ 25 小时、港股 ≈ 6 小时）
 * ⇒ 聚合出 60 分钟只有 5 根、240 分钟只有 1~2 根 ⇒ **没法看**。
 *
 * `fiveDay` 是 **5 分钟粒度**，覆盖最近 **5 个交易日**（240 根）
 * ⇒ 聚合后：15 分钟 80 根 / 30 分钟 40 根 / 60 分钟 20 根 / 240 分钟 10 根 ✅
 *
 * ## 聚合算法（对齐同花顺 / 通达信）
 *
 * 后端的 5 分钟 K 线时间戳 = **该 K 线的结束时刻**（实测 A 股当日首根 = 09:35，
 * 末根 = 15:00；上午 24 根 + 下午 24 根 = 48 根/日）。
 *
 * ```
 * 1. 排序（后端有时乱序）
 * 2. **切「时段」**：相邻间隔 > 30 分钟 ⇒ 断开
 *    （A 股 11:30→13:05 断 95 分钟；港股 12:00→13:05 断 65 分钟）
 * 3. **归并「交易日」**：相邻时段间隔 > 5 小时 ⇒ 换日
 *    （A 股 15:00→次日 09:35 断 18.5 小时 ⇒ 换日；午休 1.5 小时 ⇒ 不换日）
 * 4. **日内按「交易根数」分桶**（step = 目标周期 / 5 分钟）：
 *    - 桶未满 ⇒ **挂起**（pending），等下一个时段的根继续补
 *    - 桶满 ⇒ 输出
 *    - 换日时仍未满 ⇒ 作为「残桶」输出
 * ```
 *
 * ### 这样得到的结果（同花顺口径）
 *
 * | 周期 | A 股 | 说明 |
 * |---|---|---|
 * | 15 分钟 | 16 根/日（09:45…11:30 / 13:15…15:00） | ✅ 与同花顺一致 |
 * | 30 分钟 | 8 根/日（10:00…11:30 / 13:30…15:00） | ✅ |
 * | 60 分钟 | 4 根/日（10:30 / 11:30 / 14:00 / 15:00） | ✅ |
 * | 240 分钟 | **1 根/日**（09:30→15:00，跨过午休） | ✅ A 股一天正好 240 分钟交易时间 |
 *
 * ⚠️ **关键点**：桶**不跨午休断开**（15/30/60 分钟因上午 24 根能整除，
 *    天然在午休前收尾），而 240 分钟**必须跨午休**（上午 24 + 下午 24 = 48 = step）
 *    ⇒ 这正是「pending 挂起 + 跨时段补足」的作用。
 *
 * ### 时间戳
 *
 * 输出 K 线的 `t` = **组内最后一根的时间戳**（周期结束时刻）
 * ⇒ 与后端 `day` / `week` / `month` 口径一致，X 轴读数与视觉一致。
 */

/** 一根 K 线（与 `components/KLineChart` 的 `KBar` 同构） */
export interface AggBar {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

/** 后端 `fiveDay` 的**基础粒度**（分钟） */
export const BASE_MINUTES = 5;

/**
 * **时段切分阈值**（分钟）—— 相邻间隔超过它 ⇒ 认为是「午休 / 停牌」断开。
 *
 * 实测：A 股午休 95 分钟、港股午休 65 分钟 ⇒ 30 分钟是安全阈值。
 */
const SESSION_GAP_MINUTES = 30;

/**
 * **交易日切分阈值**（小时）—— 时段间隔超过它 ⇒ 换日。
 *
 * 实测：A 股隔夜 18.5 小时、港股 17.5 小时 ⇒ 5 小时是安全阈值。
 */
const DAY_GAP_HOURS = 5;

/**
 * 把 5 分钟粒度的 K 线聚合成目标分钟周期。
 *
 * @param bars  原始 5 分钟 K 线（**不必**已排序，内部会排）
 * @param minutes 目标周期（15 / 30 / 60 / 240）
 */
export function aggregateMinutes(bars: AggBar[], minutes: number): AggBar[] {
  if (!bars.length || minutes <= 0) return [];
  const step = Math.max(1, Math.round(minutes / BASE_MINUTES));
  const sorted = [...bars].sort((a, b) => a.t - b.t);

  /* ---------- 1. 切成「时段」 ---------- */
  const sessions: AggBar[][] = [];
  let cur: AggBar[] = [];
  for (let i = 0; i < sorted.length; i += 1) {
    const b = sorted[i];
    const prev = sorted[i - 1];
    if (prev && b.t - prev.t > SESSION_GAP_MINUTES * 60) {
      sessions.push(cur);
      cur = [];
    }
    cur.push(b);
  }
  if (cur.length) sessions.push(cur);

  /* ---------- 2. 归并成「交易日」 ---------- */
  const dayGap = DAY_GAP_HOURS * 3600;
  const days: AggBar[][][] = [];
  for (const s of sessions) {
    const last = days[days.length - 1];
    const prevSession = last?.[last.length - 1];
    const prevLast = prevSession?.[prevSession.length - 1];
    if (last && prevLast && s[0].t - prevLast.t > dayGap) {
      days.push([s]);
    } else if (last) {
      last.push(s);
    } else {
      days.push([s]);
    }
  }

  /* ---------- 3. 日内按「交易根数」分桶 ---------- */
  const out: AggBar[] = [];
  for (const day of days) {
    /** 跨时段挂起的根（凑不满一个桶时保留，等下一个时段补足） */
    let pending: AggBar[] = [];
    for (const session of day) {
      const merged = pending.concat(session);
      let i = 0;
      for (; i + step <= merged.length; i += step) {
        out.push(toBar(merged.slice(i, i + step)));
      }
      pending = merged.slice(i);
    }
    /** 换日仍不满 ⇒ 作为残桶输出（保留真实数据，不丢） */
    if (pending.length) out.push(toBar(pending));
  }
  return out;
}

/** 一组 5 分钟 K 线 → 一根目标周期 K 线 */
function toBar(group: AggBar[]): AggBar {
  const first = group[0];
  const last = group[group.length - 1];
  /** 最低价：过滤后端偶发的 0 值（用收盘价兜底） */
  const lows = group.map((g) => (g.l > 0 ? g.l : g.c));
  return {
    t: last.t,
    o: first.o,
    h: Math.max(...group.map((g) => (g.h > 0 ? g.h : g.c))),
    l: Math.min(...lows),
    c: last.c,
    v: group.reduce((sum, g) => sum + g.v, 0),
  };
}
