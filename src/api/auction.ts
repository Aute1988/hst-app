/**
 * 集合竞价 + 涨停检测接口（v2.2 新增 · 共 9 项）
 *
 * 覆盖文档 `1110.html`：
 *   3.20 GET  /market/auction-kline      集合竞价历史K
 *   3.21 GET  /market/auction-realtime   集合竞价实时快照
 *   4.6  GET  /trade/limit-up/check      涨停检测
 *   4.7  GET  /trade/limit-up/pending    涨停待审列表
 *   4.8  POST /trade/limit-up/audit      涨停板审核
 *   4.9  GET  /trade/auction/status      集合竞价窗口状态
 *   4.10 POST /trade/auction             集合竞价下单
 *   4.11 GET  /trade/auction/orders      集合竞价委托列表
 *   4.12 POST /trade/auction/{id}/cancel 集合竞价撤单
 *
 * ✅ 2026-11-10 实测：9 项全部 `code=0`（无后端缺陷）
 */
import { get, post } from './client';
import { toBack, toFront } from './codeAdapter';

/* ------------------------------------------------------------------ *
 * 类型
 * ------------------------------------------------------------------ */

/** 集合竞价类型 —— 开盘集合竞价 / 收盘集合竞价 */
export type AuctionType = 'open' | 'close';

/** 集合竞价 K 线单条 */
export interface AuctionKlineItem {
  /** 时间戳（毫秒） */
  t?: number;
  /** 时间字符串 */
  time?: string;
  /** 开盘价 / 集合竞价参考价 */
  open?: number;
  high?: number;
  low?: number;
  close?: number;
  /** 成交量 */
  volume?: number;
  /** 成交额 */
  amount?: number;
  /** 未匹配量 */
  unmatched?: number;
  /** 竞价类型 */
  type?: AuctionType | string;
  [k: string]: unknown;
}

/** 集合竞价实时快照 */
export interface AuctionRealtime {
  /** 纯代码（后端已去掉市场前缀） */
  code: string;
  /** 日期 */
  date?: string;
  /** 当前是否处于集合竞价中 */
  inAuction: boolean;
  /** 当前竞价类型 */
  type?: AuctionType | string | null;
  /** 竞价窗口信息 */
  window?: {
    startTime?: number;
    endTime?: number;
    [k: string]: unknown;
  } | null;
  /** 未匹配买量 */
  buyPending: number;
  /** 未匹配卖量 */
  sellPending: number;
  /** 买盘笔数 */
  buyCount: number;
  /** 卖盘笔数 */
  sellCount: number;
  /** 今日竞价数据 */
  today?: AuctionKlineItem | null;
  /** 镜像（镜像竞价）数据 */
  mirror?: unknown;
}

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

/** 集合竞价窗口状态 */
export interface AuctionStatus {
  auctionType: AuctionType | string;
  /** pending / open / completed */
  status: string;
  /** 开始时间（毫秒） */
  startTime: number;
  /** 结束时间（毫秒） */
  endTime: number;
  /** 服务器当前时间（毫秒） */
  serverTime: number;
}

/** 集合竞价委托 */
export interface AuctionOrder {
  id: string;
  code?: string;
  name?: string;
  market?: string;
  side?: 'buy' | 'sell';
  price?: number;
  qty?: number;
  filledQty?: number;
  status?: string;
  auctionType?: AuctionType | string;
  createdAt?: number;
  [k: string]: unknown;
}

/* ------------------------------------------------------------------ *
 * 3.20 集合竞价历史K
 * ------------------------------------------------------------------ */

export interface AuctionKlineQuery {
  code: string;
  market?: 'CN' | 'HK' | 'US';
  /** all / open / close */
  type?: 'all' | 'open' | 'close';
  date?: string;
  start?: string;
  end?: string;
}

export async function fetchAuctionKline(
  query: AuctionKlineQuery,
): Promise<{ code: string; list: AuctionKlineItem[] }> {
  const data = await get<{ code: string; list: AuctionKlineItem[] }>(
    '/market/auction-kline',
    {
      query: {
        code: toBack(query.code, query.market ?? 'CN'),
        type: query.type ?? 'all',
        date: query.date ?? '',
        start: query.start ?? '',
        end: query.end ?? '',
      },
    },
  );
  return { code: toFront(data?.code ?? ''), list: data?.list ?? [] };
}

/* ------------------------------------------------------------------ *
 * 3.21 集合竞价实时快照
 * ------------------------------------------------------------------ */

export async function fetchAuctionRealtime(
  code: string,
  date?: string,
  market: 'CN' | 'HK' | 'US' = 'CN',
): Promise<AuctionRealtime> {
  const data = await get<AuctionRealtime>('/market/auction-realtime', {
    query: { code: toBack(code, market), date: date ?? '' },
  });
  return { ...data, code: toFront(data?.code ?? code) };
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

/* ------------------------------------------------------------------ *
 * 4.9 集合竞价窗口状态
 * ------------------------------------------------------------------ */

export async function fetchAuctionStatus(
  auctionType: AuctionType | '' = 'open',
): Promise<AuctionStatus> {
  return get<AuctionStatus>('/trade/auction/status', { query: { auctionType } });
}

/* ------------------------------------------------------------------ *
 * 4.10 集合竞价下单
 * ------------------------------------------------------------------ */

export interface PlaceAuctionOrderPayload {
  code: string;
  market: 'CN' | 'HK' | 'US';
  side: 'buy' | 'sell';
  price: number;
  qty: number;
  auctionType: AuctionType;
}

export async function placeAuctionOrder(
  payload: PlaceAuctionOrderPayload,
): Promise<AuctionOrder> {
  const data = await post<AuctionOrder>('/trade/auction', {
    ...payload,
    code: toBack(payload.code, payload.market),
  });
  return data?.code ? { ...data, code: toFront(data.code) } : data;
}

/* ------------------------------------------------------------------ *
 * 4.11 集合竞价委托列表
 * ------------------------------------------------------------------ */

export interface AuctionOrderQuery {
  auctionType?: AuctionType | '';
  status?: string;
  page?: number;
  pageSize?: number;
}

export async function fetchAuctionOrders(
  query: AuctionOrderQuery = {},
): Promise<{ list: AuctionOrder[]; total: number }> {
  const data = await get<{ list: AuctionOrder[]; total: number }>(
    '/trade/auction/orders',
    {
      query: {
        auctionType: query.auctionType ?? '',
        status: query.status ?? '',
        page: query.page ?? 1,
        pageSize: query.pageSize ?? 20,
      },
    },
  );
  return {
    list: (data?.list ?? []).map((o) =>
      o?.code ? { ...o, code: toFront(o.code) } : o,
    ),
    total: data?.total ?? 0,
  };
}

/* ------------------------------------------------------------------ *
 * 4.12 集合竞价撤单
 * ------------------------------------------------------------------ */

export async function cancelAuctionOrder(id: string): Promise<AuctionOrder> {
  const data = await post<AuctionOrder>(
    `/trade/auction/${encodeURIComponent(id)}/cancel`,
    { id },
  );
  return data?.code ? { ...data, code: toFront(data.code) } : data;
}
