/**
 * 涨停检测接口（v2.2 新增 · 3 项）
 *
 * 覆盖文档 `1110.html`：
 *   4.6  GET  /trade/limit-up/check      涨停检测
 *   4.7  GET  /trade/limit-up/pending    涨停待审列表
 *   4.8  POST /trade/limit-up/audit      涨停板审核
 *
 * ✅ 2026-11-10 实测：3 项全部 `code=0`（无后端缺陷）
 *
 * ⚠️ **2026-11-14 用户需求** —— 「集合竞价删除」。
 *    ⇒ 原 `auction.ts` 中的**集合竞价相关接口已全部移除**
 *    （`/market/auction-kline` / `/market/auction-realtime` /
 *      `/trade/auction/status` / `POST /trade/auction` /
 *      `/trade/auction/orders` / `/trade/auction/{id}/cancel`）。
 *    ⇒ 本文件**改名**为 `limitUp.ts`（原名已与内容不符），
 *      只保留**涨停检测**这一独立功能（详情页涨停价 + 我的订单涨停审核）。
 */
import { get, post } from './client';
import { toBack } from './codeAdapter';

/* ------------------------------------------------------------------ *
 * 类型
 * ------------------------------------------------------------------ */

/**
 * 涨停检测结果。
 *
 * ⚠️ **2026-11-14 实测** —— **只有 A 股返回完整字段**：
 * ```
 * GET /trade/limit-up/check?code=sh600519&market=CN
 *   { "isLimitUp":false,"isLimitDown":false,"currentPrice":1435.26,
 *     "prevClose":1435.26,"change":0,"limitUpPrice":1578.79,
 *     "limitDownPrice":1291.73,"tip":"" }
 * GET /trade/limit-up/check?code=hk00700&market=HK
 *   { "isLimitUp":false,"tip":"" }        ← ⚠️ 只有 2 个字段
 * GET /trade/limit-up/check?code=gb_aapl&market=US
 *   { "isLimitUp":false,"tip":"" }        ← ⚠️ 只有 2 个字段
 * ```
 * ⇒ 非 A 股时其余字段**缺失**（不是 0）⇒ 类型必须允许 `undefined`。
 *
 * ⚠️ 另：该接口**需要登录**（未登录返 `40100`）。
 */
export interface LimitUpCheck {
  /** 是否涨停 */
  isLimitUp: boolean;
  /** 是否跌停（⚠️ 非 A 股时后端不返回） */
  isLimitDown?: boolean;
  /** 当前价（⚠️ 非 A 股时后端不返回） */
  currentPrice?: number;
  /** 昨收（⚠️ 非 A 股时后端不返回） */
  prevClose?: number;
  /** 涨跌额（⚠️ 非 A 股时后端不返回） */
  change?: number;
  /** 涨停价（⚠️ 非 A 股时后端不返回） */
  limitUpPrice?: number;
  /** 跌停价（⚠️ 非 A 股时后端不返回） */
  limitDownPrice?: number;
  /** 提示文案 */
  tip: string;
}

/** 涨停待审委托 */
export interface LimitUpPendingItem {
  id: string;
  code?: string;
  name?: string;
  market?: string;
  side?: 'buy' | 'sell';
  price?: number;
  qty?: number;
  status?: string;
  createdAt?: number;
  [k: string]: unknown;
}

/* ------------------------------------------------------------------ *
 * 4.6 涨停检测
 * ------------------------------------------------------------------ */

export async function fetchLimitUpCheck(
  code: string,
  market: 'CN' | 'HK' | 'US' = 'CN',
): Promise<LimitUpCheck> {
  return get<LimitUpCheck>('/trade/limit-up/check', {
    query: { code: toBack(code, market), market },
  });
}

/* ------------------------------------------------------------------ *
 * 4.7 涨停待审列表
 * ------------------------------------------------------------------ */

export async function fetchLimitUpPending(
  page = 1,
  pageSize = 20,
): Promise<{ list: LimitUpPendingItem[]; total: number }> {
  const data = await get<{ list: LimitUpPendingItem[]; total: number }>(
    '/trade/limit-up/pending',
    { query: { page, pageSize } },
  );
  return { list: data?.list ?? [], total: data?.total ?? 0 };
}

/* ------------------------------------------------------------------ *
 * 4.8 涨停板审核
 * ------------------------------------------------------------------ */

/** approve / reject */
export type LimitUpAuditAction = 'approve' | 'reject';

export async function auditLimitUp(
  id: string,
  action: LimitUpAuditAction,
  remark?: string,
): Promise<LimitUpPendingItem> {
  return post<LimitUpPendingItem>('/trade/limit-up/audit', {
    id,
    action,
    remark: remark ?? '',
  });
}
