/**
 * 交易时段判断 —— 决定「交易中 / 已收盘 / 午休 / 休市」文案。
 *
 * ⚠️ **2026-11-13 新增**
 *
 * 背景：原型里 CN/HK 是写死的 `交易中 <clock>`，
 *   ⇒ **收盘后仍然显示「交易中」**（用户反馈的 bug）。
 *
 * ⇒ 现在按各市场的真实交易时段（含法定节假日近似规则）判断。
 *
 * ⚠️ 后端 `1111` 接口清单里 **没有交易状态接口**
 *   （`/market/*` 全是行情数据：quotes / indices / sectors / kline …），
 *   ⇒ 只能前端按时段推算。
 *
 * 时段依据：
 *   - A 股（UTC+8）：09:30-11:30 / 13:00-15:00，周末 + 法定节假日休市
 *   - 港股（UTC+8）：09:30-12:00 / 13:00-16:00，周末 + 法定节假日休市
 *   - 美股（美东 UTC-4/-5）：09:30-16:00
 *     ⇒ 换算到北京时间：夏令时 21:30-次日 04:00 / 冬令时 22:30-次日 05:00
 *
 * ⚠️ **所有时区换算都基于 UTC 瞬时**，不依赖设备本地时区 ——
 *   否则在非 UTC+8 的设备上（如海外手机）A 股时段会算错。
 */

/** 市场键 */
export type MarketKey = 'CN' | 'HK' | 'US';

export interface MarketSessionState {
  /** 是否处于交易时段（可下单） */
  open: boolean;
  /** 状态文案（不含时间），如「交易中」「已收盘」「午间休市」 */
  label: string;
  /** 是否是「休市但很快会开市」（如盘前） */
  preOpen?: boolean;
}

const MIN = 60 * 1000;
const DAY_MS = 86400000;

/* ------------------------------------------------------------------ *
 * 时区工具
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
function zonedParts(utcMs: number, offsetHours: number) {
  const t = new Date(utcMs + offsetHours * 60 * MIN);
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
 * 法定节假日（仅覆盖主要 A 股 / 港股休市日，调休以交易所公告为准）
 * ------------------------------------------------------------------ */

/** 固定公休日（1/1、5/1、10/1）—— 每年都休市 */
const FIXED_HOLIDAY_MMDD = new Set(['0101', '0501', '1001']);

/**
 * 2026 年 A 股 / 港股主要休市日（不含调休补班日）。
 * ⚠️ 按实际年份维护；跨年后需更新。
 */
const HOLIDAYS_2026 = new Set([
  // 元旦
  '0101', '0102',
  // 春节（2026 春节 2/17）
  '0216', '0217', '0218', '0219', '0220', '0223',
  // 清明
  '0406',
  // 劳动节
  '0501', '0504', '0505',
  // 端午（2026 端午 6/19）
  '0619',
  // 中秋 + 国庆
  '0925', '1001', '1002', '1005', '1006', '1007', '1008',
]);

/** 2027 年（预留，年初再校准） */
const HOLIDAYS_2027 = new Set([
  '0101',
  '0205', '0206', '0207', '0208', '0209', '0212',
  '0405',
  '0503', '0504', '0505',
  '0609',
  '0915', '1001', '1004', '1005', '1006', '1007',
]);

function holidaySet(year: number): Set<string> {
  if (year === 2026) return HOLIDAYS_2026;
  if (year === 2027) return HOLIDAYS_2027;
  return new Set<string>();
}

/** 是否法定节假日（传入的是目标时区下的年月日） */
function isHoliday(year: number, month: number, date: number): boolean {
  const mmdd = `${String(month).padStart(2, '0')}${String(date).padStart(2, '0')}`;
  if (FIXED_HOLIDAY_MMDD.has(mmdd)) return true;
  return holidaySet(year).has(mmdd);
}

/* ------------------------------------------------------------------ *
 * 美股夏令时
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
 * 时段判断
 * ------------------------------------------------------------------ */

/**
 * 判断 A 股 / 港股交易时段（固定 UTC+8）。
 */
export function getCnSession(d: Date, market: 'CN' | 'HK'): MarketSessionState {
  const p = zonedParts(toUtcMs(d), 8);
  if (p.weekday === 0 || p.weekday === 6) {
    return { open: false, label: '休市' };
  }
  if (isHoliday(p.year, p.month, p.date)) {
    return { open: false, label: '休市' };
  }

  const t = p.minutes;
  if (market === 'CN') {
    // 09:30-11:30 / 13:00-15:00
    if (t >= 9 * 60 + 30 && t < 11 * 60 + 30) return { open: true, label: '交易中' };
    if (t >= 11 * 60 + 30 && t < 13 * 60) return { open: false, label: '午间休市' };
    if (t >= 13 * 60 && t < 15 * 60) return { open: true, label: '交易中' };
    if (t >= 9 * 60 && t < 9 * 60 + 30) return { open: false, label: '未开盘', preOpen: true };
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
  const approx = zonedParts(utcMs, -5);
  const dst = isUsDstDay(approx.year, approx.month, approx.date);

  // 再用正确的偏移换算（EDT = UTC-4，EST = UTC-5）
  const p = zonedParts(utcMs, dst ? -4 : -5);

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

/**
 * 统一入口：取某市场的交易状态。
 */
export function getMarketSession(market: MarketKey, d: Date = new Date()): MarketSessionState {
  if (market === 'US') return getUsSession(d);
  return getCnSession(d, market);
}

/**
 * 生成状态文案（原型 `mktStatus` 的形式）。
 *
 * - 交易中 → `交易中 MM-DD HH:mm:ss`
 * - 其他   → `已收盘` / `午间休市` / `未开盘` / `休市`
 */
export function marketStatusText(
  market: MarketKey,
  clock: string,
  d: Date = new Date(),
): string {
  const st = getMarketSession(market, d);
  if (st.open) return `交易中 ${clock}`;
  return st.label;
}
