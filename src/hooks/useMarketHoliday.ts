/**
 * ⭐⭐ **2026-11-28** —— **休市日提示 Hook**。
 *
 * ## 为什么需要
 *
 * 周末 / 节假日行情接口返回的是**最后一个交易日**的收盘快照，
 * 用户看到「价格不动」却不知道是休市 ⇒ 容易误判成数据出问题。
 *
 * ⇒ 行情页 / 详情页顶部要明确提示：
 * 「今日 A 股休市 · 展示的是 11 月 27 日收盘快照 · 下次交易 11 月 30 日」。
 *
 * ## 数据来源
 *
 * | 数据 | 来源 |
 * |---|---|
 * | 是否休市 / 下一交易日 | `GET /config/trade-time`（`src/api/tradeTimeCache.ts`） |
 * | 快照截止日 | 行情快照的 `t`（`src/api/snapshotClock.ts`） |
 *
 * ## 用法
 *
 * ```tsx
 * const notice = useMarketHolidayNotice('CN');
 * if (notice) return <HolidayBanner notice={notice} />;
 * ```
 */

import { useMemo, useSyncExternalStore } from 'react';
import { getMarketHolidayNotice, getMarketsHolidayNotice } from '../utils/marketHoliday';
import { useTradeTimeVersion } from '../utils/marketSession';
import {
  getSnapshotClockVersion,
  getSnapshotTs,
  subscribeSnapshotClock,
} from '../api/snapshotClock';
import type { MarketKey } from '../types/market';

/**
 * 取某市场的**休市日提示**（`null` = 交易日 / 后端数据未到位）。
 *
 * @param market 市场
 */
export function useMarketHolidayNotice(
  market: MarketKey,
): ReturnType<typeof getMarketHolidayNotice> {
  /**
   * ⭐ 订阅交易时段版本号 —— 后端时段到位 / 定时刷新后自动重算。
   */
  const tradeTimeVersion = useTradeTimeVersion();

  /**
   * ⭐ 订阅快照时钟版本号 —— 行情拉到后自动补上「数据截止日」。
   */
  const clockVersion = useSyncExternalStore(
    subscribeSnapshotClock,
    getSnapshotClockVersion,
    getSnapshotClockVersion,
  );

  return useMemo(
    () => getMarketHolidayNotice(market, getSnapshotTs(market) || undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [market, tradeTimeVersion, clockVersion],
  );
}

/**
 * ⭐⭐ **2026-11-28** —— **多市场休市提示**（自选页「全部」Tab 用）。
 *
 * ⚠️ 三个市场的休市日**可能不同**（例如美股感恩节休市、A股正常交易）
 * ⇒ 合并成一条提示，而不是只报第一个。
 */
export function useMarketsHolidayNotice(
  markets: MarketKey[],
): ReturnType<typeof getMarketsHolidayNotice> {
  const tradeTimeVersion = useTradeTimeVersion();
  const clockVersion = useSyncExternalStore(
    subscribeSnapshotClock,
    getSnapshotClockVersion,
    getSnapshotClockVersion,
  );

  /** 市场列表要排序才能作为稳定依赖 */
  const key = [...markets].sort().join(',');

  return useMemo(
    () => getMarketsHolidayNotice(key.split(',') as MarketKey[]),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key, tradeTimeVersion, clockVersion],
  );
}
