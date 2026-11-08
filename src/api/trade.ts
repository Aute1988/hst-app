/**
 * 交易接口（下单 / 撤单 / 委托 / 费用）
 */
import { get, post } from './client';
import { toBack, toFront } from './codeAdapter';
import type { ApiOrder, ApiOrderCalc, ApiTradeRule, ApiFeeGroups } from './types';

/* ------------------------------------------------------------------ *
 * 5.1 交易规则
 * ------------------------------------------------------------------ */

export async function fetchTradeRules(): Promise<ApiTradeRule[]> {
  const data = await get<{ list: ApiTradeRule[] }>('/trade/rules');
  return data?.list ?? [];
}

/* ------------------------------------------------------------------ *
 * 5.2 下单
 * ------------------------------------------------------------------ */

export interface PlaceOrderPayload {
  code: string;
  market: 'CN' | 'HK' | 'US';
  side: 'buy' | 'sell';
  type: 'limit' | 'market';
  /** 限价单价格（市价单不传） */
  price?: number;
  qty: number;
}

export async function placeOrder(payload: PlaceOrderPayload): Promise<ApiOrder> {
  const data = await post<ApiOrder>('/trade/orders', {
    ...payload,
    code: toBack(payload.code, payload.market),
  });
  return toFrontOrder(data);
}

/* ------------------------------------------------------------------ *
 * 5.3 委托列表
 * ------------------------------------------------------------------ */

export interface OrderQuery {
  market?: 'CN' | 'HK' | 'US';
  status?: 'reviewing' | 'pending' | 'filled' | 'cancelled';
  page?: number;
  pageSize?: number;
}

export async function fetchOrders(
  query: OrderQuery = {},
): Promise<{ list: ApiOrder[]; total: number }> {
  const data = await get<{ list: ApiOrder[]; total: number }>('/trade/orders', {
    query: { ...query },
  });
  return {
    list: (data?.list ?? []).map(toFrontOrder),
    total: data?.total ?? 0,
  };
}

/* ------------------------------------------------------------------ *
 * 5.4 可买 / 可卖数量
 * ------------------------------------------------------------------ */

export async function fetchOrderCalc(
  code: string,
  market: 'CN' | 'HK' | 'US',
): Promise<ApiOrderCalc> {
  return get<ApiOrderCalc>('/trade/orders/calc', {
    query: { code: toBack(code, market), market },
  });
}

/* ------------------------------------------------------------------ *
 * 5.5 撤单
 * ------------------------------------------------------------------ */

export async function cancelOrder(id: string): Promise<ApiOrder> {
  const data = await post<ApiOrder>(
    `/trade/orders/${encodeURIComponent(id)}/cancel`,
  );
  return toFrontOrder(data);
}

/* ------------------------------------------------------------------ *
 * 5.14 成交费用明细
 * ------------------------------------------------------------------ */

/**
 * 成交费用明细（按市场分组）。
 *
 * ⚠️ 后端路径是 `/fund/fees`（不是 `/trade/fees`）。
 */
export async function fetchFees(
  currency = 'CNY',
  side: 'buy' | 'sell' | 'all' = 'all',
): Promise<ApiFeeGroups> {
  return get<ApiFeeGroups>('/fund/fees', { query: { currency, side } });
}

/* ------------------------------------------------------------------ *
 * 内部
 * ------------------------------------------------------------------ */

function toFrontOrder(o: ApiOrder): ApiOrder {
  if (!o?.code) return o;
  const front = toFront(o.code);
  return { ...o, code: front };
}
