/**
 * 交易时段判断 —— 决定「交易中 / 已收盘 / 午休 / 休市」文案。
 *
 * ⭐⭐ **2026-11-19** —— **完全以后端 `GET /config/trade-time` 为准**。
 *
 * ## 后端口径（唯一权威，三个市场同一接口、无参数）
 *
 * ```json
 * { "serverTime": 1795020624000, "timezone": "Asia/Shanghai",
 *   "settle": { "enable": true, "CN": {"pos":1,"fund":1}, ... },
 *   "markets": {
 *     "CN": { "name":"A股", "tz":"Asia/Shanghai", "date":"2026-11-19",
 *       "isTradeDate": true, "nextTradeDate": "2026-11-20",
 *       "auction": { "open": {...}, "close": {...} },
 *       "trading": [ { "index":0,"start":"09:30","end":"11:30","startTs":...,"endTs":... }, ... ],
 *       "noCancelWindow": ["09:20-09:25","14:57-15:00"],
 *       "holidays": ["2026-01-01", ...] } } }
 * ```
 *
 * ## 判定只用后端字段
 *
 * 1. `isTradeDate === false` ⇒ **休市**；
 * 2. `holidays` 含当天 ⇒ **休市**；
 * 3. 当前落在某个 `trading[]` 的 `[startTs, endTs)` ⇒ **交易中**；
 * 4. 当前落在 `auction.open` / `auction.close` ⇒ **集合竞价**；
 * 5. 当前落在两个 `trading[]` 之间 ⇒ **午间休市**；
 * 6. 早于第一个 `trading[]` ⇒ **未开盘**；
 * 7. 晚于最后一个 `trading[]` ⇒ **已收盘**。
 *
 * ⚠️ **不校验、不修正、不改口径** —— 后端给什么就是什么。
 *
 * ## ⭐⭐ **2026-11-19 关键修正：后端没给绝对时间戳时，用墙钟 + 市场时区补算**
 *
 * 实测 `GET /config/trade-time`（三个市场同一接口）：
 *
 * | 市场 | `start` / `end`（墙钟） | `startTs` / `endTs`（绝对时间戳） |
 * |---|---|---|
 * | `HK` 港股 | ✅ `09:30` / `12:00` … | ✅ 齐全 |
 * | `US` 美股 | ✅ `09:30` / `12:00` … | ✅ 齐全 |
 * | `CN` A股  | ❌ **全是空串** | ❌ **全是 `null`** |
 *
 * ⇒ 之前只认 `*Ts` ⇒ **A 股的连续交易时段被整段丢弃** ⇒
 *   A 股永远退回「前端写死时段」⇒ 后台改了配置也不生效。
 *
 * ⇒ 现在：**先取 `*Ts`，没有就用 `start`/`end` + `markets[mkt].tz` + `date` 补算**。
 *
 * ## 节假日
 *
 * **前端不维护任何节假日表** —— 一律取后端 `markets[mkt].holidays`
 * （各市场独立配置，由后台维护）。
 *
 * ## 兜底
 *
 * 仅当**接口完全没拉到数据**（`markets` 为空）时，
 * 才降级到本文件的写死时段规则（仅保底显示，无节假日判断）。
 */

import { useSyncExternalStore } from 'react';
import {
  getTradeTimeMarket,
  getServerNow,
  subscribe as subscribeTradeTime,
  getVersion as getTradeTimeVersion,
} from '../api/tradeTimeCache';
import { zonedWallToUtc, tzOffsetMinutes, zonedParts } from './tz';
import type { ApiTradeTimeMarket, ApiTradeTimeWindow } from '../api/types';

/** 市场键 */
export type MarketKey = 'CN' | 'HK' | 'US';

export interface MarketSessionState {
  /**
   * 是否处于**可下单**时段。
   *
   * ⚠️ **2026-11-23** —— **集合竞价也算「可下单」**。
   *
   * ## 背景（用户反馈）
   *
   * 「集合竞价期间无法卖出上一个交易日买入的涨停板」。
   *
   * ## 根因
   *
   * 之前开盘集合竞价（`09:15-09:25`）被判为 `open: false`
   * ⇒ `TradeScreen.submit` 弹出「非交易时间内，无法卖出」⇒ **完全无法下单**。
   *
   * ## 事实
   *
   * A 股**开盘集合竞价（09:15-09:25）本来就可以申报委托**
   * （09:15-09:20 可撤单，09:20-09:25 不可撤单）；
   * 收盘集合竞价（14:57-15:00）同样可以申报。
   *
   * ⇒ `open` 的语义 = 「**能否提交委托**」⇒ 集合竞价期间必须是 `true`。
   */
  open: boolean;
  /**
   * 状态文案（不含时间），如「交易中」「已收盘」「午间休市」「集合竞价」
   */
  label: string;
  /** 是否是「休市但很快会开市」（如盘前） */
  preOpen?: boolean;
  /**
   * ⚠️ **2026-11-23** —— 当前是否处于**集合竞价**时段。
   *
   * 与 `open` **正交**：`open === true` 且 `auction === true`
   * ⇒ 可以下单，但界面文案显示「集合竞价」而不是「交易中」。
   */
  auction?: boolean;
}

const MIN = 60 * 1000;
const DAY_MS = 86400000;

/** 默认时区（后端 `markets[mkt].tz` 缺失时用北京时间兜底） */
const DEFAULT_TZ = 'Asia/Shanghai';

/* ------------------------------------------------------------------ *
 * 时段工具
 * ------------------------------------------------------------------ */

/**
 * 取「设备本地时间」对应的 **UTC 瞬时**（毫秒）。
 *
 * ⚠️ `Date.getTime()` 返回的就是 UTC 毫秒 ⇒ **不需要**再做偏移换算。
 *   （`getTimezoneOffset()` 只在需要「本地墙钟字段」时使用。）
 */
function toUtcMs(d: Date): number {
  return d.getTime();
}

/**
 * 取「指定 UTC 偏移时区」下的日历信息。
 *
 * @param utcMs UTC 瞬时
 * @param offsetHours 目标时区相对 UTC 的小时数（+8 = 北京，-5 = 美东冬令时）
 */
function zonedPartsByOffset(utcMs: number, offsetHours: number) {
  const t = new Date(utcMs + offsetHours * MIN);
  return {
    year: t.getUTCFullYear(),
    month: t.getUTCMonth() + 1,
    date: t.getUTCDate(),
    /** 0 = 周日 */
    weekday: t.getUTCDay(),
    /** 当天 00:00 起的分钟数 */
    minutes: t.getUTCHours() * 60 + t.getUTCMinutes(),
  };
}

/* ------------------------------------------------------------------ *
 * 法定节假日
 * ------------------------------------------------------------------ */

/**
 * ⚠️ **2026-11-18** —— **前端不再维护节假日表**。
 *
 * 节假日一律以后端 `GET /config/trade-time` 的
 * `markets[mkt].holidays` 为准（各市场独立配置，后台维护）。
 *
 * ⇒ 原先硬编码的 `FIXED_HOLIDAY_MMDD` / `HOLIDAYS_2026` / `HOLIDAYS_2027`
 *    **已全部删除**（调休 / 临时休市 / 跨年都会算错，且后台会持续更新）。
 */

/* ------------------------------------------------------------------ *
 * 美股夏令时（**仅用于前端兜底** —— 后端数据到位时不再需要）
 * ------------------------------------------------------------------ */

/**
 * 计算指定年份美国夏令时的**日历日区间**（以美东本地日历日为准）。
 *
 * 规则：开始 = 3 月第二个周日，结束 = 11 月第一个周日。
 * ⚠️ 返回「天序号」（UTC 零点 / DAY_MS），这样比较的是**日历日**。
 */
function usDstDayRange(year: number): { start: number; end: number } {
  const march = new Date(Date.UTC(year, 2, 1));
  const secondSunday = 1 + ((7 - march.getUTCDay()) % 7) + 7;
  const nov = new Date(Date.UTC(year, 10, 1));
  const firstSunday = 1 + ((7 - nov.getUTCDay()) % 7);
  return {
    start: Date.UTC(year, 2, secondSunday) / DAY_MS,
    end: Date.UTC(year, 10, firstSunday) / DAY_MS,
  };
}

/** 某个美东日历日是否处于夏令时 */
function isUsDstDay(year: number, month: number, date: number): boolean {
  const { start, end } = usDstDayRange(year);
  const day = Date.UTC(year, month - 1, date) / DAY_MS;
  return day >= start && day < end;
}

/* ------------------------------------------------------------------ *
 * 时段判断（前端兜底 —— 后端数据不可用时才走）
 * ------------------------------------------------------------------ */

/**
 * 判断 A 股 / 港股交易时段（固定 UTC+8）。
 */
export function getCnSession(d: Date, market: 'CN' | 'HK'): MarketSessionState {
  const p = zonedPartsByOffset(toUtcMs(d), 8);
  if (p.weekday === 0 || p.weekday === 6) {
    return { open: false, label: '休市' };
  }

  const t = p.minutes;
  if (market === 'CN') {
    /**
     * ⚠️ **2026-11-23** —— 集合竞价**可以下单**。
     *
     * - 开盘集合竞价 `09:15-09:25`（09:15-09:20 可撤单，09:20-09:25 不可撤单）
     * - 收盘集合竞价 `14:57-15:00`
     */
    if (t >= 9 * 60 + 15 && t < 9 * 60 + 25) {
      return { open: true, label: '集合竞价', auction: true };
    }
    if (t >= 14 * 60 + 57 && t < 15 * 60) {
      return { open: true, label: '集合竞价', auction: true };
    }
    // 09:25-11:30 / 13:00-15:00
    if (t >= 9 * 60 + 25 && t < 11 * 60 + 30) return { open: true, label: '交易中' };
    if (t >= 11 * 60 + 30 && t < 13 * 60) return { open: false, label: '午间休市' };
    if (t >= 13 * 60 && t < 14 * 60 + 57) return { open: true, label: '交易中' };
    if (t >= 9 * 60 && t < 9 * 60 + 15) return { open: false, label: '未开盘', preOpen: true };
    if (t >= 15 * 60) return { open: false, label: '已收盘' };
    return { open: false, label: '未开盘', preOpen: true };
  }

  // 港股：09:30-12:00 / 13:00-16:00
  if (t >= 9 * 60 + 30 && t < 12 * 60) return { open: true, label: '交易中' };
  if (t >= 12 * 60 && t < 13 * 60) return { open: false, label: '午间休市' };
  if (t >= 13 * 60 && t < 16 * 60) return { open: true, label: '交易中' };
  if (t >= 9 * 60 && t < 9 * 60 + 30) return { open: false, label: '未开盘', preOpen: true };
  if (t >= 16 * 60) return { open: false, label: '已收盘' };
  return { open: false, label: '未开盘', preOpen: true };
}

/**
 * 判断美股交易时段（美东 09:30-16:00）。
 *
 * ⚠️ **周末必须按美东星期判断** —— 北京时间周六凌晨 04:00-06:00
 *   对应美东周五下午，**美股仍在交易**。
 */
export function getUsSession(d: Date): MarketSessionState {
  const utcMs = toUtcMs(d);

  // 先按冬令时（EST, UTC-5）粗算美东日历日 → 判断是否夏令时
  const approx = zonedPartsByOffset(utcMs, -5);
  const dst = isUsDstDay(approx.year, approx.month, approx.date);

  // 再用正确的偏移换算（EDT = UTC-4，EST = UTC-5）
  const p = zonedPartsByOffset(utcMs, dst ? -4 : -5);

  // 美东周末 ⇒ 休市
  if (p.weekday === 0 || p.weekday === 6) {
    return { open: false, label: '休市' };
  }

  const t = p.minutes;
  // 美东 09:30-16:00
  if (t >= 9 * 60 + 30 && t < 16 * 60) return { open: true, label: '交易中' };
  // 美东 04:00-09:30 ⇒ 盘前
  if (t >= 4 * 60 && t < 9 * 60 + 30) return { open: false, label: '未开盘', preOpen: true };
  // 美东 16:00 之后 ⇒ 已收盘（次日凌晨 04:00 之前）
  if (t >= 16 * 60) return { open: false, label: '已收盘' };
  return { open: false, label: '未开盘', preOpen: true };
}

/* ------------------------------------------------------------------ *
 * ⭐⭐ 后端时段解析（唯一权威）
 * ------------------------------------------------------------------ */

/**
 * ⭐⭐ **2026-11-19** —— **把后端的一个时段窗口解析成绝对时间戳区间**。
 *
 * ## 逐字段独立取用（后端给了哪个就用哪个，缺的才补算）
 *
 * | 字段 | 优先 | 兜底 |
 * |---|---|---|
 * | `startTs` | 后端绝对时间戳 | `start` 墙钟 + 市场 `tz` + 市场 `date` 补算 |
 * | `endTs`   | 后端绝对时间戳 | `end` 墙钟 + 市场 `tz` + 市场 `date` 补算 |
 *
 * ## 为什么需要补算
 *
 * 实测后端 **A 股（CN）** 的 `trading[]` 两项：
 * ```json
 * { "start":"", "end":"",       "startTs":null, "endTs":null,       "index":0 }
 * { "start":"", "end":"01:00",  "startTs":null, "endTs":1795021200000,"index":1 }
 * ```
 * ⇒ 墙钟与时间戳**同时缺失** ⇒ 只认 `*Ts` 的旧逻辑会把该窗口**整段丢掉**。
 *
 * ⚠️ **隔夜时段**：补算出的 `end` 若 `≤ start`（如美股 21:30 → 次日 04:00），
 *    则 `end` 归到**次日**。
 *
 * ⚠️ 后端**显式给了** `endTs` 时**不改动**（以接口为准）。
 */
function resolveWindow(
  w: ApiTradeTimeWindow | undefined,
  tz: string,
  date: string,
): { startTs: number; endTs: number } | null {
  if (!w) return null;

  const startHm = typeof w.start === 'string' ? w.start.trim() : '';
  const endHm = typeof w.end === 'string' ? w.end.trim() : '';

  /** 开始时刻 */
  let startTs: number | null =
    typeof w.startTs === 'number' && Number.isFinite(w.startTs)
      ? w.startTs
      : startHm
        ? zonedWallToUtc(tz, date, startHm, 0)
        : null;

  /** 结束时刻 */
  let endTs: number | null =
    typeof w.endTs === 'number' && Number.isFinite(w.endTs)
      ? w.endTs
      : endHm
        ? zonedWallToUtc(tz, date, endHm, 0)
        : null;

  if (startTs === null || endTs === null) return null;

  /** 补算出来的 end 若 ≤ start ⇒ 隔夜时段 ⇒ end 归到次日 */
  if (endTs <= startTs && !(typeof w.endTs === 'number' && Number.isFinite(w.endTs))) {
    const nextDay = zonedWallToUtc(tz, date, endHm, 1);
    if (nextDay !== null && nextDay > startTs) endTs = nextDay;
  }

  return { startTs, endTs };
}

/**
 * ⭐⭐ **2026-11-19** —— **按后端时段配置判断**（`GET /config/trade-time`）。
 *
 * ## 判定顺序
 *
 * 1. 当前落在某个 `trading[]` 的 `[startTs, endTs)` ⇒ **交易中**；
 * 2. 当前落在开盘 / 收盘集合竞价 `[startTs, endTs)` ⇒ **集合竞价**；
 * 3. 当前落在**两个交易时段之间**（如 A 股 11:30-13:00）⇒ **午间休市**；
 * 4. 第一个交易时段之前 ⇒ **未开盘**（盘前）；
 * 5. 最后一个交易时段之后 ⇒ **已收盘**。
 *
 * ## ⭐⭐ **连续时段缺失时的处理（A 股实测）**
 *
 * 实测后端 **A 股（CN）** 的 `trading[]` 两项墙钟/时间戳全空
 * ⇒ 解析不出任何连续交易时段。
 *
 * ⇒ 此时**只保留集合竞价的判定**（后端给了就用），
 *    其余状态（交易中 / 午休 / 未开盘 / 已收盘）**交回前端兜底**
 *    ⇒ 避免出现「09:26 之后一直显示已收盘」这种比兜底更差的结果。
 *
 * ⚠️ **不校验、不修正、不改口径** —— 后端给什么就是什么。
 */
function getBackendSession(
  mkt: ApiTradeTimeMarket,
  nowMs: number,
): MarketSessionState | null {
  const tz = mkt.tz || DEFAULT_TZ;
  const date = mkt.date || '';

  const trading = (mkt.trading ?? [])
    .map((w) => resolveWindow(w, tz, date))
    .filter((x): x is { startTs: number; endTs: number } => x !== null)
    .sort((a, b) => a.startTs - b.startTs);

  const openAuction = resolveWindow(mkt.auction?.open, tz, date);
  const closeAuction = resolveWindow(mkt.auction?.close, tz, date);

  const inWindow = (w: { startTs: number; endTs: number } | null) =>
    !!w && nowMs >= w.startTs && nowMs < w.endTs;

  /**
   * ① 集合竞价（开盘 / 收盘）—— **优先于**连续交易时段判定。
   *
   * ⚠️ **2026-11-23** —— 收盘集合竞价（14:57-15:00）与后端 `trading[1]`
   *   （13:00-15:00）**有重叠** ⇒ 若先判连续交易，收盘竞价会被显示成「交易中」。
   *
   * ⇒ 集合竞价优先 ⇒ 文案如实显示「集合竞价」。
   */
  if (inWindow(openAuction) || inWindow(closeAuction)) {
    /**
     * ⚠️ **2026-11-23** —— 集合竞价**可以下单**（`open: true`）。
     *
     * A 股开盘集合竞价（09:15-09:25）与收盘集合竞价（14:57-15:00）
     * 本来就接受委托申报 ⇒ 不能拦。
     */
    return { open: true, label: '集合竞价', auction: true };
  }

  /** ② 连续交易时段 ⇒ 交易中 */
  for (const w of trading) {
    if (nowMs >= w.startTs && nowMs < w.endTs) {
      return { open: true, label: '交易中' };
    }
  }

  /**
   * ③ 连续时段完全解析不出来 ⇒ 只能靠集合竞价判定，
   *    其余状态交回**前端兜底**（`getMarketSession` 里处理）。
   */
  if (!trading.length) return null;

  /** ④ 午间休市 —— 落在两个连续交易时段之间 */
  const first = trading[0];
  const last = trading[trading.length - 1];
  if (trading.length > 1 && nowMs >= first.endTs && nowMs < last.startTs) {
    return { open: false, label: '午间休市' };
  }

  /** ⑤ 盘前（第一个时段开始前） */
  if (nowMs < first.startTs) {
    return { open: false, label: '未开盘', preOpen: true };
  }

  /** ⑥ 已收盘（最后一个时段结束后） */
  return { open: false, label: '已收盘' };
}

/**
 * ⭐⭐ **2026-11-18** —— **后端休市日清单命中**（`markets[mkt].holidays`）。
 *
 * ⚠️ `isTradeDate` 只覆盖「当天」⇒ 若后端 `isTradeDate` 尚未刷新到当天
 *    （或要判断未来/过去的某个日期），必须查 `holidays` 清单。
 *
 * ⚠️ **用后端 `date` 字段**（该市场时区下的当天），
 *    而不自己推算 ⇒ 完全以接口为准。
 */
function isBackendHoliday(mkt: ApiTradeTimeMarket): boolean {
  const list = mkt.holidays;
  if (!list || !list.length) return false;
  const today = mkt.date;
  if (!today) return false;
  return list.indexOf(today) >= 0;
}

/**
 * 统一入口：取某市场的交易状态。
 *
 * ⭐⭐ **2026-11-18** —— **完全以接口为准**。
 *
 * ## 流程
 *
 * 1. 后端有该市场数据 ⇒ **直接用后端口径**（休市 / 交易中 / 集合竞价 / 午间休市 / 未开盘 / 已收盘）；
 * 2. 后端**完全没有**该市场数据（或该市场时段无法解析）⇒ 降级到前端写死规则（仅兜底）。
 *
 * ⚠️ **不校验、不修正、不改口径** —— 后端给什么就是什么。
 */
export function getMarketSession(market: MarketKey, d: Date = new Date()): MarketSessionState {
  const nowMs = d.getTime();
  const backend = getTradeTimeMarket(market);

  if (backend) {
    /** ① 休市判定 —— 后端 `isTradeDate` / `holidays` */
    if (backend.isTradeDate === false || isBackendHoliday(backend)) {
      return { open: false, label: '休市' };
    }

    /** ② 时段判定 —— 后端口径 */
    const s = getBackendSession(backend, nowMs);
    if (s) return s;
  }

  /** ③ 兜底：接口无该市场数据 */
  if (market === 'US') return getUsSession(d);
  return getCnSession(d, market);
}

/**
 * ⭐⭐ **2026-11-18** —— **服务端权威时间**下的交易状态。
 *
 * 与 `getMarketSession()` 的区别：时间源用**后端 `serverTime`**
 * （而不是设备本地时钟）⇒ 设备时间被改 / 时区错乱时依然正确。
 */
export function getMarketSessionByServerTime(market: MarketKey): MarketSessionState {
  return getMarketSession(market, new Date(getServerNow()));
}

/**
 * 生成状态文案（原型 `mktStatus` 的形式）。
 *
 * - 交易中 → `交易中 MM-DD HH:mm:ss`
 * - 其他   → `已收盘` / `午间休市` / `未开盘` / `休市` / `集合竞价`
 *
 * ⭐⭐ **2026-11-18** —— 判定时间源用**后端 `serverTime`**（未传 `d` 时）。
 *
 * ⭐⭐ **2026-11-19** —— `clock` 参数改为**可选**：
 * - 传了 ⇒ 沿用调用方的时钟（兼容旧调用）；
 * - 不传 ⇒ 用**该市场时区**的时钟（与状态判定口径一致）。
 */
export function marketStatusText(
  market: MarketKey,
  clock?: string,
  d?: Date,
): string {
  const st =
    d === undefined ? getMarketSessionByServerTime(market) : getMarketSession(market, d);
  /**
   * ⚠️ **2026-11-23** —— 集合竞价时**不能显示「交易中」**。
   *
   * 集合竞价虽然可下单，但性质与连续竞价不同 ⇒ 文案必须如实区分。
   */
  if (st.auction) return `集合竞价 ${clock ?? marketClockText(market, d?.getTime())}`;
  if (st.open) return `交易中 ${clock ?? marketClockText(market, d?.getTime())}`;
  return st.label;
}

/**
 * ⭐⭐ **2026-11-19** —— **取某市场的交易时段文案**（后端口径）。
 *
 * 用于「交易时间说明」类文案（客服问答 / 帮助中心），
 * 让用户看到的时段**与后台配置一致**，而不是前端写死的字符串。
 *
 * 例：`A股 09:30-11:30、13:00-15:00`
 */
export function marketTradingHoursText(market: MarketKey): string {
  const mkt = getTradeTimeMarket(market);
  if (!mkt) return '';

  const tz = mkt.tz || DEFAULT_TZ;
  const date = mkt.date || '';

  const windows = (mkt.trading ?? [])
    .map((w) => {
      const r = resolveWindow(w, tz, date);
      if (!r) return null;
      const p = (n: number) => String(n).padStart(2, '0');
      /** 墙钟显示用「市场时区」而非 UTC */
      const s = zonedParts(r.startTs, tz);
      const e = zonedParts(r.endTs, tz);
      return `${p(s.hour)}:${p(s.minute)}-${p(e.hour)}:${p(e.minute)}`;
    })
    .filter((x): x is string => !!x);

  return windows.join('、');
}

/**
 * ⭐⭐ **2026-11-19** —— **交易时段版本号**（订阅用）。
 *
 * 后端时段到位 / 定时刷新后版本号递增 ⇒
 * 页面用它 `useSyncExternalStore` 订阅 ⇒ 状态文案能自动更新
 * （否则页面会一直显示前端兜底的旧值）。
 */
export function useTradeTimeVersion(): number {
  return useSyncExternalStore(subscribeTradeTime, getTradeTimeVersion, getTradeTimeVersion);
}

/**
 * ⭐⭐ **2026-11-19** —— **当前市场时区的墙钟偏移（分钟）**。
 *
 * 用于把「市场本地时间」与「设备本地时间」对齐
 * （如美股详情页显示「美东 16:00:00」）。
 */
export function marketTzOffsetMinutes(market: MarketKey, atMs?: number): number {
  const mkt = getTradeTimeMarket(market);
  const tz = mkt?.tz || DEFAULT_TZ;
  return tzOffsetMinutes(atMs ?? getServerNow(), tz);
}

/**
 * ⭐⭐ **2026-11-19** —— **某市场的「本地时钟」**（`MM-DD HH:mm:ss`）。
 *
 * ## 为什么不用设备本地时间
 *
 * 交易状态判定用的是**后端 `serverTime`**（权威），
 * 但原型 `data-clock` 显示的是 `formatClock(new Date())`（**设备本地时间**）
 * ⇒ 海外设备 / 设备时钟被改时，**状态与时钟对不上**
 * （比如状态判定是北京时间 09:30「交易中」，时钟却显示伦敦 01:30）。
 *
 * ⇒ 现在：时钟统一按**该市场的时区**显示（后端 `markets[mkt].tz`），
 *    与状态判定口径**完全一致**。
 *
 * @param market 市场
 * @param atMs   指定时刻（默认用**后端权威时间**）
 */
export function marketClockText(market: MarketKey, atMs?: number): string {
  const mkt = getTradeTimeMarket(market);
  const tz = mkt?.tz || DEFAULT_TZ;
  const ms = atMs ?? getServerNow();
  const p = zonedParts(ms, tz);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(p.month)}-${pad(p.date)} ${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}`;
}
