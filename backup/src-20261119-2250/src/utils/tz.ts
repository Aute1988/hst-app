/**
 * 时区工具 —— 把「某时区的墙钟时间」换算成**绝对 UTC 毫秒**。
 *
 * ⭐⭐ **2026-11-19** —— 为「后端 `GET /config/trade-time` 时段解析」新增。
 *
 * ## 为什么需要
 *
 * 后端 `markets[mkt]` 同时给两种表示：
 * - **墙钟**：`start` / `end`（`"09:30"`）—— 某个**时区**下的时间
 * - **绝对时间戳**：`startTs` / `endTs` —— 已算好的 UTC 毫秒
 *
 * ⚠️ 实测后端**并非每个市场都给了绝对时间戳**：
 *   - `HK` / `US` → `startTs` / `endTs` 齐全 ✅
 *   - `CN`（A股）→ `start` / `end` / `startTs` / `endTs` **全为空** ❌
 *
 * ⇒ 只能用**墙钟 + 市场时区**自己补算绝对时间戳（否则该市场的时段被整段丢弃）。
 *
 * ## 为什么不用 `Date` 的本地时区
 *
 * `new Date('2026-11-19T09:30:00')` 按**设备本地时区**解析
 * ⇒ 海外设备上算出来的绝对时间完全错误。
 * ⇒ 必须显式指定 IANA 时区名（后端 `markets[mkt].tz`）。
 */

/** 一分钟（毫秒） */
const MIN = 60 * 1000;

/** 毫秒取整到秒（消除 `Date.now()` 的毫秒尾数） */
function floorSec(ms: number): number {
  return Math.floor(ms / 1000) * 1000;
}

/** 取某一瞬间在指定 IANA 时区下的墙钟字段 */
export function zonedParts(
  utcMs: number,
  tz: string,
): {
  year: number;
  month: number;
  date: number;
  hour: number;
  minute: number;
  second: number;
} {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const parts: Record<string, string> = {};
  dtf.formatToParts(new Date(utcMs)).forEach((p) => {
    if (p.type !== 'literal') parts[p.type] = p.value;
  });
  /** `en-US` + `hour12:false` 在午夜会输出 `24` ⇒ 归一为 `0` */
  let hour = Number(parts.hour);
  if (hour === 24) hour = 0;
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    date: Number(parts.day),
    hour,
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

/**
 * 指定瞬间在指定时区的 **UTC 偏移（分钟，东为正）**。
 *
 * 例：`Asia/Shanghai` → `480`；`America/New_York` → `-300`（冬令时）/ `-240`（夏令时）。
 */
export function tzOffsetMinutes(utcMs: number, tz: string): number {
  const p = zonedParts(utcMs, tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.date, p.hour, p.minute, p.second);
  return Math.round((asUtc - floorSec(utcMs)) / MIN);
}

/**
 * 把「某时区 + 某日期 + `HH:mm`」换算成**绝对 UTC 毫秒**。
 *
 * @param tz   IANA 时区名（后端 `markets[mkt].tz`）
 * @param date `YYYY-MM-DD`（后端 `markets[mkt].date` = 该市场时区下的当天）
 * @param hm   `HH:mm` 墙钟
 * @param dayOffset 跨天偏移（`0` = 当天，`1` = 次日）—— 用于「隔夜时段」（如美股 21:30→次日 04:00）
 * @returns UTC 毫秒；`date` / `hm` 格式非法时返回 `null`
 */
export function zonedWallToUtc(
  tz: string,
  date: string,
  hm: string,
  dayOffset = 0,
): number | null {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date ?? '');
  const tm = /^(\d{1,2}):(\d{2})$/.exec(hm ?? '');
  if (!dm || !tm) return null;

  const y = Number(dm[1]);
  const mo = Number(dm[2]);
  const d = Number(dm[3]);
  const hh = Number(tm[1]);
  const mm = Number(tm[2]);
  if (hh > 24 || mm > 59) return null;

  /** 先按 UTC 猜一个，再用真实偏移修正（两轮即可收敛，含夏令时切换） */
  const guess = Date.UTC(y, mo - 1, d + dayOffset, hh, mm, 0);
  let ts = guess - tzOffsetMinutes(guess, tz) * MIN;
  ts = guess - tzOffsetMinutes(ts, tz) * MIN;
  return ts;
}
