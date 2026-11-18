/**
 * ⭐⭐ **2026-11-18** —— **后端交易时段缓存**（`GET /config/trade-time`）。
 *
 * ## 为什么要有这一层
 *
 * 之前 `src/utils/marketSession.ts` 的时段判断是**前端写死**的：
 * - A股 09:30-11:30 / 13:00-15:00
 * - 港股 09:30-12:00 / 13:00-16:00
 * - 美股 09:30-16:00（美东）
 *
 * 节假日也是**前端硬编码**（`HOLIDAYS_2026` / `HOLIDAYS_2027`）
 * ⇒ 调休 / 临时休市 / 假期调整必然算错，跨年后直接失效。
 *
 * ## 现在
 *
 * 后端 `GET /config/trade-time` 给出**权威**时段：
 * - `markets[mkt].trading[]` —— 连续交易时段（含 `startTs` / `endTs` 绝对时间戳）
 * - `markets[mkt].auction` —— 开盘 / 收盘集合竞价
 * - `markets[mkt].isTradeDate` —— 当天是否交易日
 * - `markets[mkt].holidays` —— 休市日清单
 * - `settle` —— T+1 交收规则（持仓 / 资金各几天）
 *
 * ⚠️ **优先用 `*Ts`** —— 后端已按该市场时区算好绝对 UTC 毫秒，
 *    不受设备本地时区影响。
 *
 * ## 降级
 *
 * 接口失败 ⇒ `TRADE_TIME` 为 `null`
 * ⇒ `src/utils/marketSession.ts` 走**前端兜底**逻辑（写死时段 + 节假日表），
 *    仅保证接口挂掉时页面仍有显示，**正常情况一律以接口为准**。
 */

import type { ApiTradeTime, ApiTradeTimeMarket } from './types';

/** 后端交易时段数据（`null` = 尚未拉取 / 拉取失败 ⇒ 走前端兜底） */
let TRADE_TIME: ApiTradeTime | null = null;

/** 交收规则（后端权威） */
let SETTLE_RULES_BACKEND: ApiTradeTime['settle'] | null = null;

/** 是否已拉取过（区分「没拉过」与「拉了但为空」） */
let fetched = false;

/**
 * ⭐⭐ **2026-11-18** —— **服务端时钟偏移**（毫秒）。
 *
 * 后端给了 `serverTime` ⇒ 可算出「服务端时间 - 设备本地时间」。
 * ⇒ 设备时钟不准（用户手动改时间 / 时区错乱）时，交易时段判断依然正确。
 *
 * 取最近一次成功响应的偏移值（`null` = 未拿到 ⇒ 用设备时间）。
 */
let clockOffset: number | null = null;

/**
 * ⭐⭐ **2026-11-18** —— 版本号（订阅者用）。
 *
 * 后端时段到位后，已挂载的页面（详情页 / 行情页 / 自选页）要重渲染，
 * 否则「交易中 / 已收盘」文案会一直停留在**前端兜底**的旧值。
 */
let version = 0;

/** 订阅者集合 */
const listeners = new Set<() => void>();

function emit() {
  version += 1;
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function getVersion() {
  return version;
}

/** 写入后端交易时段 */
export function applyRemoteTradeTime(data: ApiTradeTime | null): void {
  TRADE_TIME = data;
  fetched = true;
  SETTLE_RULES_BACKEND = data?.settle ?? null;

  /**
   * ⚠️ **服务端时钟偏移** —— 后端 `serverTime` 是权威时间。
   *
   * 偏移 = 服务端时间 - 设备本地时间（响应往返耗时不计，取近似即可）。
   */
  if (typeof data?.serverTime === 'number') {
    clockOffset = data.serverTime - Date.now();
  }

  emit();
}

/** 取后端交易时段（`null` = 不可用 ⇒ 前端兜底） */
export function getTradeTime(): ApiTradeTime | null {
  return TRADE_TIME;
}

/** 是否已拉取过交易时段 */
export function hasFetchedTradeTime(): boolean {
  return fetched;
}

/** 取某市场的时段配置（`undefined` = 后端没给该市场） */
export function getTradeTimeMarket(mkt: 'CN' | 'HK' | 'US'): ApiTradeTimeMarket | undefined {
  return TRADE_TIME?.markets?.[mkt];
}

/** 取后端交收规则（各市场：持仓交收天数 / 资金交收天数） */
export function getTradeTimeSettle(): ApiTradeTime['settle'] | null {
  return SETTLE_RULES_BACKEND;
}

/**
 * ⭐⭐ **2026-11-18** —— **服务端权威时间**（UTC 毫秒）。
 *
 * 后端 `serverTime` + 缓存的时钟偏移 ⇒ 设备时钟不准时也准。
 * 未拉到后端数据时返回 `Date.now()`（退化为设备时间）。
 */
export function getServerNow(): number {
  return Date.now() + (clockOffset ?? 0);
}

/** 时钟偏移（毫秒；`null` = 未知） */
export function getClockOffset(): number | null {
  return clockOffset;
}

/**
 * ⭐⭐ **2026-11-18** —— 订阅交易时段版本号。
 *
 * 页面用它做 `useSyncExternalStore` ⇒ 后端时段到位 / 刷新后自动重渲染。
 */
export { subscribe, getVersion };
