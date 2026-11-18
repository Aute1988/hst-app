/**
 * 资金接口（钱包 / 出入金 / 兑换 / 汇率）
 */
import { get, post } from './client';
import { toBack, toFront } from './codeAdapter';
import type {
  ApiDepositChannels,
  ApiDepositOrder,
  ApiExchange,
  ApiFundRecords,
  ApiFxRates,
  ApiPositions,
  ApiSettle,
  ApiUsdtDepositConfig,
  ApiWallet,
  ApiWithdrawOrder,
} from './types';

/* ------------------------------------------------------------------ *
 * 5.1 钱包
 * ------------------------------------------------------------------ */

export async function fetchWallet(): Promise<ApiWallet> {
  const data = await get<ApiWallet>('/fund/wallet');
  return {
    ...data,
    wallets: data?.wallets ?? [],
    /**
     * ⭐⭐ **2026-11-19** —— **账户总盈亏**（`data.pnl`）。
     *
     * ⚠️ 之前这个字段被**整个丢掉**（`fetchWallet` 只透传 `wallets`）
     *    ⇒ 资产页「总盈亏」只能退回 `positions.summary.profit`（**只有浮动**）。
     *
     * 后端实测：`pnl = { floating:1490, realized:358267.91, total:359757.91 }`
     */
    pnl: data?.pnl ?? null,
  };
}

/**
 * ⭐ **v2.8** —— T+1 交收明细（`GET /fund/settle`）
 *
 * ⚠️ **2026-11-14 实测** —— 无参即可，响应结构：
 * ```json
 * { "enable": true,
 *   "rules": { "CN": { "posDays": 1, "fundDays": 1 },
 *              "HK": { "posDays": 0, "fundDays": 2 },
 *              "US": { "posDays": 0, "fundDays": 1 } },
 *   "funds": [], "positions": [], "items": [], "done": [],
 *   "summary": { "fundTotal": 0, "lockedQtySum": 0, "pendingCount": 0 } }
 * ```
 * - `rules` 很有价值：**CN 股票 T+1 / 港股股票 T+0 / 港股资金 T+2**。
 * - `items` = 在途（待交收）；`done` = 已交收。
 */
export async function fetchSettle(): Promise<ApiSettle> {
  const data = await get<ApiSettle>('/fund/settle');
  return {
    ...data,
    rules: data?.rules ?? {},
    funds: data?.funds ?? [],
    positions: data?.positions ?? [],
    items: data?.items ?? [],
    done: data?.done ?? [],
    summary: data?.summary ?? { fundTotal: 0, lockedQtySum: 0, pendingCount: 0 },
  };
}

/* ------------------------------------------------------------------ *
 * 5.2 汇率（CNY 基准 · 实时）
 * ------------------------------------------------------------------ */
export async function fetchFxRates(): Promise<ApiFxRates> {
  return get<ApiFxRates>('/fund/fx-rates');
}

/**
 * 取「1 单位 `from` 等值多少人民币」。
 *
 * 后端 `base=CNY`，`rates` 里是 `CNY→X`，
 * 这里反算成 `X→CNY`（门槛计算需要这个方向）。
 */
export function rateToCNY(rates: ApiFxRates | null, from: string): number {
  if (!rates?.rates?.length) return 1;
  const hit = rates.rates.find(
    (r) => r.from === 'CNY' && r.to === from,
  );
  if (!hit || !hit.rate) return 1;
  return 1 / hit.rate;
}

/** 折算成人民币 */
export function toCNY(
  rates: ApiFxRates | null,
  amount: number,
  from: string,
): number {
  if (from === 'CNY') return amount;
  return amount * rateToCNY(rates, from);
}

/* ------------------------------------------------------------------ *
 * 5.3 持仓
 * ------------------------------------------------------------------ */

export async function fetchPositions(): Promise<ApiPositions> {
  const data = await get<ApiPositions>('/fund/positions');
  return {
    ...data,
    positions: (data?.positions ?? []).map((p) => ({
      ...p,
      code: toFront(p.code),
    })),
  };
}

/* ------------------------------------------------------------------ *
 * 5.4 充值通道
 * ------------------------------------------------------------------ */

export async function fetchDepositChannels(
  currency?: string,
): Promise<ApiDepositChannels> {
  const data = await get<ApiDepositChannels>('/fund/deposit-channels', {
    query: { currency },
  });
  return { channels: data?.channels ?? [] };
}

/* ------------------------------------------------------------------ *
 * 5.5 USDT 充值配置
 * ------------------------------------------------------------------ */

export async function fetchUsdtDepositConfig(): Promise<ApiUsdtDepositConfig> {
  return get<ApiUsdtDepositConfig>('/fund/usdt-deposit-config');
}

/* ------------------------------------------------------------------ *
 * 5.6 / 5.7 充值
 * ------------------------------------------------------------------ */

export interface DepositPayload {
  currency: string;
  amount: number;
  method: 'bank' | 'usdt';
  /** method=bank 时必填 */
  channelId?: string;
  /** method=usdt 时必填 */
  network?: string;
  /** ⚠️ 转账凭证（必填） */
  voucherImageId?: string;
}

/**
 * 创建充值单。
 *
 * ⚠️ **2026-11-14 实测复核 —— 后端已修复**：
 * ```
 * POST /fund/deposits { currency:'CNY', amount:50, method:'bank', channelId:1,
 *                       voucherImageId:'OSS_00000097' }
 * → HTTP 200 code=0
 *   { "id":31, "orderSn":"C2026111406553696105176b0dde6c0d", "currency":"CNY",
 *     "amount":50, "amountCNY":50, "fxRate":1, "fxTime":1794610536,
 *     "voucherImageId":"OSS_00000097", "status":"reviewing" }
 * ```
 * ⇒ 旧注释里的「带合法 `voucherImageId` 必返 HTTP 500」**已不复存在**。
 *
 * ⚠️ **注意**：USDT 充值**必须**带凭证，否则返 `40001 请先上传转账凭证`。
 */
export async function submitDeposit(
  payload: DepositPayload,
): Promise<ApiDepositOrder> {
  return post<ApiDepositOrder>('/fund/deposits', payload);
}

export async function fetchDeposits(
  query: { status?: string; page?: number; pageSize?: number } = {},
): Promise<{ list: ApiDepositOrder[]; total: number; summary?: Record<string, number> }> {
  const data = await get<{
    list: ApiDepositOrder[];
    total: number;
    summary?: Record<string, number>;
  }>('/fund/deposits', { query: { ...query } });
  return { list: data?.list ?? [], total: data?.total ?? 0, summary: data?.summary };
}

/* ------------------------------------------------------------------ *
 * 5.8 / 5.9 / 5.10 提现
 * ------------------------------------------------------------------ */

export interface WithdrawPayload {
  currency: string;
  amount: number;
  /** ⚠️ 资金密码（6 位数字）—— **后端必填**，缺失返 `40001` */
  fundPassword: string;
  /**
   * ⚠️ **银行提现**（后端 v2.1 实测口径）：
   *   `bankName` / `bankAccount` / `holder` **三者均为必填**，
   *   缺失返 `40001 bankName / bankAccount / holder 均为必填`。
   *   ⚠️ 后端**不接受** `cardId`（绑卡 ID）——必须展开成上面三个明文字段。
   */
  bankName?: string;
  bankAccount?: string;
  holder?: string;
  /**
   * ⚠️ **USDT 链上提现**：网络字段名是 `network`（**不是** `net`）。
   */
  network?: string;
  address?: string;
}

export async function submitWithdraw(
  payload: WithdrawPayload,
): Promise<ApiWithdrawOrder> {
  return post<ApiWithdrawOrder>('/fund/withdrawals', payload);
}

export async function fetchWithdrawals(
  query: { status?: string; page?: number; pageSize?: number } = {},
): Promise<{ items: ApiWithdrawOrder[] }> {
  const data = await get<{ items: ApiWithdrawOrder[] }>('/fund/withdrawals', {
    query: { ...query },
  });
  return { items: data?.items ?? [] };
}

export async function cancelWithdraw(id: string): Promise<ApiWithdrawOrder> {
  return post<ApiWithdrawOrder>(
    `/fund/withdrawals/${encodeURIComponent(id)}/cancel`,
  );
}

/* ------------------------------------------------------------------ *
 * 5.11 资金流水
 * ------------------------------------------------------------------ */

export async function fetchFundRecords(
  query: { type?: 'deposit' | 'withdraw'; page?: number; pageSize?: number } = {},
): Promise<ApiFundRecords> {
  const data = await get<ApiFundRecords>('/fund/records', { query: { ...query } });
  return { items: data?.items ?? [] };
}

/* ------------------------------------------------------------------ *
 * 5.12 / 5.13 货币兑换
 * ------------------------------------------------------------------ */

export interface ExchangePayload {
  from: string;
  to: string;
  amount: number;
}

export async function submitExchange(
  payload: ExchangePayload,
): Promise<ApiExchange> {
  return post<ApiExchange>('/fund/exchanges', payload);
}

export async function fetchExchanges(): Promise<{ items: ApiExchange[] }> {
  const data = await get<{ items: ApiExchange[] }>('/fund/exchanges');
  return { items: data?.items ?? [] };
}

/* ------------------------------------------------------------------ *
 * 5.14 成交费用明细（见 `trade.fetchFees`，后端路径在 `/fund/fees`）
 * ------------------------------------------------------------------ */

export { fetchFees } from './trade';

/* ------------------------------------------------------------------ *
 * 12.1 / 12.2 汇率折算（展示用）
 * ------------------------------------------------------------------ */

export interface ConvertResult {
  from: string;
  to: string;
  amount: number;
  converted: number;
  rate: number;
  rateTime: number;
}

export function convertFx(
  payload: { amount: number; from: string; to: string },
): Promise<ConvertResult> {
  return post<ConvertResult>('/fund/fx/convert', payload);
}

export function convertFxBatch(
  items: { amount: number; from: string; to: string }[],
): Promise<{ list: ConvertResult[]; rateTime: number }> {
  return post<{ list: ConvertResult[]; rateTime: number }>(
    '/fund/fx/convert-batch',
    { items },
  );
}

/* ------------------------------------------------------------------ *
 * 辅助：持仓代码（前端 → 后端）
 * ------------------------------------------------------------------ */

export function positionCode(code: string, market?: 'CN' | 'HK' | 'US'): string {
  return toBack(code, market);
}
