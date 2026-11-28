/**
 * ⭐⭐ **2026-11-28** —— **休市日提示**（「今日 X 股休市，展示的是最后一个交易日快照」）。
 *
 * ## 为什么需要
 *
 * 周末 / 节假日 / 临时休市时，行情接口返回的仍是**最后一个交易日**的收盘快照。
 * ⇒ 用户看到「价格不动、涨跌为 0」却不知道是休市 ⇒ 容易误判成数据坏了。
 *
 * ⇒ 需要在行情页顶部明确提示：**今日休市 + 数据截止到哪一天**。
 *
 * ## 数据来源（全部后端，无前端硬编码）
 *
 * | 数据 | 来源 |
 * |---|---|
 * | 是否交易日 | `GET /config/trade-time` → `markets[mkt].isTradeDate` |
 * | 下一交易日 | 同上 → `markets[mkt].nextTradeDate` |
 * | 休市清单 | 同上 → `markets[mkt].holidays` |
 * | **快照截止日** | 行情快照的 `t` 字段（Unix 秒）→ 按**市场时区**换算成日期 |
 *
 * ## 时区口径
 *
 * ⚠️ **必须按「市场时区」换算快照日期**，不能用设备本地时区 ——
 *    美股快照 `t = 2026-11-27 18:00 UTC` ⇒ 美东是 11-27；
 *    但设备在 UTC+8 时显示的是 11-28 ⇒ 会显示错日期。
 *
 * ⚠️ 后端 `markets[US].tz` 实测**错标成 `Asia/Shanghai`**（见
 *    `MARKET_TZ_OVERRIDE`）⇒ 美股一律用 `America/New_York`。
 */

import { getTradeTimeMarket, getServerNow } from '../api/tradeTimeCache';
import { getSnapshotTs } from '../api/snapshotClock';
import { zonedParts } from './tz';
import type { MarketKey } from '../types/market';

/**
 * ⚠️ **后端 `markets[US].tz` 实测错标** —— `Asia/Shanghai`（应为 `America/New_York`）。
 *
 * 实测 2026-11-28：`markets.US.tz = "Asia/Shanghai"`，
 * 但 `markets.US.trading` 是 `09:30-12:00 / 13:00-22:00`（= 美东 21:30-04:00）
 * ⇒ 后端把美股时间**当北京时间**存了。
 *
 * ⇒ 前端展示时**按市场真实时区**覆盖：
 * - `CN` / `HK` → `Asia/Shanghai`
 * - `US` → `America/New_York`
 */
const MARKET_TZ_OVERRIDE: Record<MarketKey, string> = {
  CN: 'Asia/Shanghai',
  HK: 'Asia/Shanghai',
  US: 'America/New_York',
};

/** 取某市场的展示时区（覆盖后端错标的 `tz`） */
export function marketDisplayTz(market: MarketKey): string {
  return MARKET_TZ_OVERRIDE[market] ?? 'Asia/Shanghai';
}

/** 市场中文名（用于提示文案） */
const MARKET_LABEL: Record<MarketKey, string> = {
  CN: 'A股',
  HK: '港股',
  US: '美股',
};

/** `YYYY-MM-DD` → `M月D日` */
function fmtMd(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
  if (!m) return iso;
  return `${Number(m[2])}月${Number(m[3])}日`;
}

export interface MarketHolidayNotice {
  /** 市场键 */
  market: MarketKey;
  /** 市场中文名（`A股` / `港股` / `美股`） */
  label: string;
  /**
   * 休市类型
   * - `weekend` —— 周末
   * - `holiday` —— 法定节假日 / 后台配置的休市日
   */
  kind: 'weekend' | 'holiday';
  /** 今日日期（市场时区，`YYYY-MM-DD`） */
  today: string;
  /** 下一交易日（`YYYY-MM-DD`；后端没给则 `undefined`） */
  nextTradeDate?: string;
  /**
   * **快照截止日**（`YYYY-MM-DD`）—— 数据实际对应的交易日。
   *
   * ⚠️ 后端没给 `t` 时为 `undefined` ⇒ 文案退化为「上一个交易日的收盘数据」。
   */
  snapshotDate?: string;
  /** 完整提示文案 */
  text: string;
  /** 简短副标题（详情页 / 状态栏用） */
  short: string;
  /**
   * ⭐⭐ **2026-11-28** —— **副标题**（横幅正文）。
   *
   * 形如：`展示的是 11 月 27 日收盘快照 · 下次交易 11 月 30 日`
   */
  detail: string;
}

/**
 * 取某市场当天的**休市日提示**（`null` = 正常交易日 / 后端数据未到位）。
 *
 * @param market 市场
 * @param snapshotTs 行情快照的时间戳（Unix **秒**）—— 用来算「数据截止日」；
 *                   不传则自动取 `src/api/snapshotClock.ts` 记录的快照时刻
 */
export function getMarketHolidayNotice(
  market: MarketKey,
  snapshotTs?: number,
): MarketHolidayNotice | null {
  const cfg = getTradeTimeMarket(market);
  if (!cfg) return null;

  const tz = marketDisplayTz(market);
  const nowMs = getServerNow();

  /** 后端给的 `date` 是该市场时区下的当天（权威） */
  const today = cfg.date ?? formatIsoDate(zonedParts(nowMs, tz));

  /**
   * 判定是否休市。
   *
   * ⚠️ **优先用 `isTradeDate`**（后端权威）；为 `undefined` 时才查 `holidays` 清单。
   */
  const holidays = cfg.holidays ?? [];
  const inHolidayList = holidays.indexOf(today) >= 0;
  const isClosed =
    cfg.isTradeDate === false ||
    (cfg.isTradeDate === undefined && inHolidayList);

  if (!isClosed) return null;

  /** 休市类型：命中节假日清单 ⇒ 节假日；否则（周末）⇒ 周末 */
  const kind: 'weekend' | 'holiday' = inHolidayList ? 'holiday' : 'weekend';

  /**
   * 快照截止日 —— 取行情 `t`（Unix 秒）按**市场时区**换算。
   *
   * ⚠️ `t` 是**数据产生时刻**，休市日拿到的是**最后一个交易日收盘**那一刻。
   */
  const ts = snapshotTs || getSnapshotTs(market) || undefined;
  let snapshotDate: string | undefined;
  if (typeof ts === 'number' && Number.isFinite(ts) && ts > 0) {
    const p = zonedParts(ts * 1000, tz);
    snapshotDate = `${p.year}-${pad2(p.month)}-${pad2(p.date)}`;
  }

  const nextTradeDate = cfg.nextTradeDate;
  const label = MARKET_LABEL[market];

  /** 副标题（横幅正文） */
  const detailParts: string[] = [];
  detailParts.push(
    snapshotDate
      ? `展示的是 ${fmtMd(snapshotDate)} 收盘快照`
      : '展示的是上一个交易日收盘快照',
  );
  if (nextTradeDate) detailParts.push(`下次交易 ${fmtMd(nextTradeDate)}`);
  const detail = detailParts.join(' · ');

  /** 主文案 */
  const text = buildText(label, kind, today, nextTradeDate, snapshotDate);

  /** 副标题（短） */
  const short = `今日${label}休市 · ${detail}`;

  return { market, label, kind, today, nextTradeDate, snapshotDate, text, short, detail };
}

/**
 * ⭐⭐ **2026-11-28** —— **多市场休市提示**（「全部」Tab 用）。
 *
 * ## 为什么
 *
 * 自选页的「全部」Tab 同时展示 A股 / 港股 / 美股
 * ⇒ 三个市场可能**休市日不同**（例如美股感恩节休市、A股正常交易）。
 *
 * ⇒ 需要把**所有休市的市场**合并成一条提示，而不是只报第一个。
 *
 * @param markets 市场列表
 */
export function getMarketsHolidayNotice(
  markets: MarketKey[],
): MarketHolidayNotice | null {
  const notices = markets
    .map((m) => getMarketHolidayNotice(m))
    .filter((n): n is MarketHolidayNotice => !!n);

  if (!notices.length) return null;
  if (notices.length === 1) return notices[0];

  /**
   * 多市场休市 ⇒ 合并文案。
   *
   * 例：`今日 A股/美股休市 · 展示的是 11 月 27 日收盘快照`
   */
  const labels = notices.map((n) => n.label).join('/');
  const kinds = notices.some((n) => n.kind === 'holiday') ? 'holiday' : 'weekend';
  const reason = kinds === 'holiday' ? '节假日休市' : '周末休市';

  /** 快照截止日 —— 各市场可能不同 ⇒ 取最新的那个（最有参考价值） */
  const withDate = notices.filter((n) => n.snapshotDate);
  const snapshotDate = withDate.length
    ? withDate.map((n) => n.snapshotDate as string).sort().slice(-1)[0]
    : undefined;

  /** 下一交易日 —— 取最早的（用户最先能交易的那天） */
  const nextDates = notices
    .map((n) => n.nextTradeDate)
    .filter((d): d is string => !!d)
    .sort();
  const nextTradeDate = nextDates.length ? nextDates[0] : undefined;

  const detailParts: string[] = [];
  detailParts.push(
    snapshotDate
      ? `展示的是 ${fmtMd(snapshotDate)} 收盘快照`
      : '展示的是上一个交易日收盘快照',
  );
  if (nextTradeDate) detailParts.push(`下次交易 ${fmtMd(nextTradeDate)}`);
  const detail = detailParts.join(' · ');

  const first = notices[0];
  return {
    market: first.market,
    label: labels,
    kind: kinds,
    today: first.today,
    nextTradeDate,
    snapshotDate,
    text: `今日${labels}${reason} · ${detail}`,
    short: `今日${labels}休市 · ${detail}`,
    detail,
  };
}

/** 组装主文案 */
function buildText(
  label: string,
  kind: 'weekend' | 'holiday',
  today: string,
  nextTradeDate?: string,
  snapshotDate?: string,
): string {
  /**
   * ⚠️ **主文案与横幅标题保持一致**（`今日 X股休市`），
   *    节假日/周末的区别放在 `detail` 里说明，避免啰嗦。
   */
  void kind;
  void today;
  const parts: string[] = [`今日${label}休市`];

  if (snapshotDate) {
    parts.push(`展示的是 ${fmtMd(snapshotDate)} 收盘快照`);
  } else {
    parts.push('展示的是上一个交易日收盘快照');
  }

  if (nextTradeDate) {
    parts.push(`下次交易 ${fmtMd(nextTradeDate)}`);
  }

  return parts.join(' · ');
}

/** `zonedParts` → `YYYY-MM-DD` */
function formatIsoDate(p: { year: number; month: number; date: number }): string {
  return `${p.year}-${pad2(p.month)}-${pad2(p.date)}`;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}
