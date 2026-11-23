/**
 * 交易接口（下单 / 撤单 / 委托 / 费用）
 */
import { get, post } from './client';
import { toBack, toFront } from './codeAdapter';
import { hasValidTs } from '../utils/format';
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

/**
 * 可买 / 可卖数量。
 *
 * ⚠️ **2026-11-23 修复** —— **必须传 `side`**。
 *
 * ## 背景（用户反馈）
 *
 * 「集合竞价期间无法卖出上一个交易日买入的涨停板」。
 *
 * ## 根因（实测）
 *
 * 后端 `GET /trade/orders/calc` 的 `side` 参数**不传时按「买入」处理**
 * ⇒ 卖出场景下 `availableQty` / `maxSellQty` 恒为 `0`
 * ⇒ 前端 `maxSellQty` 算出 0 ⇒ **「无可用持仓，无法卖出」**
 *    ⇒ 上一交易日买入的涨停板根本卖不出去。
 *
 * 后端文档（`docs/后端接口需求文档.md` 4.4）明确要求传 `side`。
 *
 * @param side 买 / 卖（**必传** —— 不传后端会按买入算，返回 0 可卖数量）
 */
export async function fetchOrderCalc(
  code: string,
  market: 'CN' | 'HK' | 'US',
  side: 'buy' | 'sell' = 'buy',
): Promise<ApiOrderCalc> {
  return get<ApiOrderCalc>('/trade/orders/calc', {
    query: { code: toBack(code, market), market, side },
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

/**
 * ⚠️ **2026-11-18 后端缺陷兜底** —— 从**订单 ID** 反解真实创建时间。
 *
 * ## 实测取证
 *
 * `GET /trade/orders` 返回的 `createdAt` **全是 `2026000`**（年份×1000，后端缺陷值），
 * 而 `GET /trade/orders/{id}` 走的**根本不是详情接口**（后端把它也当列表路由，返回全量列表）。
 *
 * ## 解法
 *
 * 后端订单 ID 形如 `O202611181337066640db6c9c2d45dfd`
 * ⇒ `O` + `YYYYMMDDHHmmss` + 随机串 ⇒ **前 15 位就是本地时区的创建时间**。
 *
 * 例：`O20261118133706...` ⇒ `2026-11-18 13:37:06`
 *
 * ⚠️ 该时间戳是**后端服务器本地时区（Asia/Shanghai）**的墙上时间，
 *    不是 UTC ⇒ 不能用 `Date.UTC` ⇒ 必须用 `new Date(y, m-1, d, hh, mm, ss)` 本地构造。
 */
function orderIdCreatedAt(id: string): number {
  /** `O` + 14 位（YYYYMMDDHHmmss） */
  const m = /^O(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/.exec(id ?? '');
  if (!m) return 0;
  const [y, mo, d, hh, mm, ss] = [m[1], m[2], m[3], m[4], m[5], m[6]].map(Number);
  const ms = new Date(y, mo - 1, d, hh, mm, ss, 0).getTime();
  /** 合理性校验：不能是 1970 / 未来太远 */
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  if (ms > Date.now() + 86400000) return 0;
  return ms;
}

/**
 * 后端订单 → 前端订单。
 *
 * ⚠️ **2026-11-18** —— `createdAt` 为后端缺陷值（`2026000`）时，
 *    用**订单 ID** 反解的真实时间兜底 ⇒ 否则「当日订单」永远为空。
 */
function toFrontOrder(o: ApiOrder): ApiOrder {
  if (!o?.code) return o;
  const front = toFront(o.code);
  const createdAt = hasValidTs(o.createdAt) ? o.createdAt : orderIdCreatedAt(o.id);
  return { ...o, code: front, createdAt };
}
