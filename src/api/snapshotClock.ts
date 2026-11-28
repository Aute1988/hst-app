/**
 * ⭐⭐ **2026-11-28** —— **各市场「行情快照截止时刻」记录器**。
 *
 * ## 为什么需要
 *
 * 休市日（周末 / 节假日）行情是**最后一个交易日**的收盘快照 ⇒
 * 用户需要知道「数据停在哪天」。
 *
 * ⚠️ **不同接口的 `t` 语义不同**（实测 2026-11-28）：
 *
 * | 接口 | `t` 的含义 | 可用？ |
 * |---|---|---|
 * | `/market/quotes` | **数据产生时刻**（稳定不变；实测 `sh600519 t=1795762800` = 11-27 15:00 收盘） | ✅ |
 * | `/market/indices` | **服务端写入时刻**（每轮都变，实测等于「当前时间」） | ❌ |
 * | `/market/rank` | 无 `t` 字段 | ❌ |
 *
 * ⇒ **只有 `/market/quotes` 的 `t` 能用来算「快照截止日」**。
 *
 * ## 数据流
 *
 * `applyRemoteQuotes()`（`src/api/remoteCache.ts`）在写行情表时
 * **顺手记录**每个市场的最大 `t` ⇒ 这里只做存储 + 订阅。
 */

import type { MarketKey } from '../types/market';

/** 各市场的快照截止时刻（Unix 秒） */
const SNAPSHOT_TS: Record<MarketKey, number> = {
  CN: 0,
  HK: 0,
  US: 0,
};

/** 版本号（订阅者用） */
let version = 0;

/** 订阅者集合 */
const listeners = new Set<() => void>();

/**
 * 记录某市场的快照截止时刻。
 *
 * @param market 市场
 * @param ts 数据时刻（Unix 秒）；非法值直接忽略
 */
export function recordSnapshotTs(market: MarketKey, ts: number | undefined): void {
  if (!market) return;
  if (typeof ts !== 'number' || !Number.isFinite(ts) || ts <= 0) return;
  if (ts <= SNAPSHOT_TS[market]) return;
  SNAPSHOT_TS[market] = ts;
  version += 1;
  listeners.forEach((l) => l());
}

/** 取某市场的快照截止时刻（Unix 秒；`0` = 尚无数据） */
export function getSnapshotTs(market: MarketKey): number {
  return SNAPSHOT_TS[market] ?? 0;
}

/** 订阅（返回取消订阅函数） */
export function subscribeSnapshotClock(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/** 当前版本号 */
export function getSnapshotClockVersion(): number {
  return version;
}
