/**
 * 融资融券接口（Margin）
 *
 * ⚠️ **v2.1 新增模块**（`text1109.html` 第 8b 组，9 项）。
 * 实测确认后端全部可用：
 *   - `GET  /margin/account`           → 200，账户资产/负债汇总
 *   - `POST /margin/apply`             → 200，创建融资/融券申请
 *   - `GET  /margin/applies`           → 200，申请记录
 *   - `GET  /margin/contracts`         → 200，合约列表
 *   - `GET  /margin/contracts/{mcid}`  → 200，合约详情
 *   - `POST /margin/contracts/{mcid}/repay`   → 200，融资还款
 *   - `POST /margin/contracts/{mcid}/return`  → 200，融券买券还券
 *   - `GET  /margin/liquidations`      → 200，强制平仓记录
 *
 * ⚠️ **业务约束（实测）**：
 *   - `POST /margin/apply` 在**未开通 A股交易权限**时返回 `40300`；
 *   - 申请记录里 `status` 是**数字**（`0`=待审核），但 apply 的返回值里 `status` 是**字符串**（`pending`）。
 */
import { get, post } from './client';

/* ------------------------------------------------------------------ *
 * 类型
 * ------------------------------------------------------------------ */

export interface ApiMarginAccount {
  totalAssets: number;
  cashBalance: number;
  positionValue: number;
  totalBorrow: number;
  totalShortValue: number;
  totalInterest: number;
  totalDebt: number;
  netAssets: number;
  /** 维持担保比例（%），无负债时后端返 `999` */
  maintenanceRatio: number;
  /** 是否预警 */
  warn: boolean;
  marginContractCount: number;
  shortContractCount: number;
}

/** 申请记录（`GET /margin/applies`） */
export interface ApiMarginApply {
  id: number;
  /** `margin`=融资 / `short`=融券 */
  type: 'margin' | 'short';
  /** 类型中文名（融资 / 融券） */
  typeName: string;
  /** 标的代码（后端格式） */
  code: string;
  name: string;
  market: string;
  amount: number;
  leverage: number;
  /** ⚠️ 列表里是**数字**（`0`=待审核） */
  status: number;
  statusName: string;
  remark: string;
  createdAt: number;
}

/** 申请记录（`POST /margin/apply` 的返回值 —— `status` 是**字符串**） */
export interface ApiMarginApplyResult {
  id: number;
  type: 'margin' | 'short';
  code: string;
  amount: number;
  leverage: number;
  status: string;
  createdAt: number;
}

/** 合约 */
export interface ApiMarginContract {
  id: number;
  /** `margin`=融资合约 / `short`=融券合约 */
  contractType: 'margin' | 'short';
  typeName?: string;
  code: string;
  name: string;
  market: string;
  amount: number;
  /** 已还金额 */
  repaid?: number;
  /** 剩余应还 */
  outstanding?: number;
  interest?: number;
  leverage?: number;
  status?: number | string;
  statusName?: string;
  createdAt?: number;
}

/** 强制平仓记录 */
export interface ApiMarginLiquidation {
  id: number;
  code: string;
  name: string;
  amount: number;
  price: number;
  /** 强平时间 */
  ts?: number;
  createdAt?: number;
}

/* ------------------------------------------------------------------ *
 * 接口
 * ------------------------------------------------------------------ */

/** 8b.1 融资融券账户 */
export function fetchMarginAccount(): Promise<ApiMarginAccount> {
  return get<ApiMarginAccount>('/margin/account');
}

/** 8b.2 融资 / 融券申请 */
export interface MarginApplyPayload {
  /** `margin`=融资 / `short`=融券 */
  type: 'margin' | 'short';
  /** 标的代码 */
  code: string;
  /** 标的名称（可空） */
  name?: string;
  market: string;
  amount: number;
  /** 杠杆倍数 */
  leverage: number;
}

export function applyMargin(
  payload: MarginApplyPayload,
): Promise<ApiMarginApplyResult> {
  return post<ApiMarginApplyResult>('/margin/apply', payload);
}

/** 8b.3 申请记录 */
export async function fetchMarginApplies(
  query: { type?: '' | 'margin' | 'short' } = {},
): Promise<ApiMarginApply[]> {
  const data = await get<{ list: ApiMarginApply[] }>('/margin/applies', {
    query: { ...query },
  });
  return data?.list ?? [];
}

/** 8b.4 合约列表 */
export async function fetchMarginContracts(
  query: { type?: '' | 'margin' | 'short' } = {},
): Promise<ApiMarginContract[]> {
  const data = await get<{ list: ApiMarginContract[] }>('/margin/contracts', {
    query: { ...query },
  });
  return data?.list ?? [];
}

/** 8b.5 合约详情 */
export function fetchMarginContract(
  id: number | string,
  contractType?: 'margin' | 'short',
): Promise<ApiMarginContract> {
  return get<ApiMarginContract>(
    `/margin/contracts/${encodeURIComponent(String(id))}`,
    { query: { contractType } },
  );
}

/** 8b.6 融资还款 */
export function repayMarginContract(
  id: number | string,
  amount: number,
): Promise<ApiMarginContract> {
  return post<ApiMarginContract>(
    `/margin/contracts/${encodeURIComponent(String(id))}/repay`,
    { amount },
  );
}

/** 8b.7 融券买券还券 */
export function returnMarginContract(
  id: number | string,
): Promise<ApiMarginContract> {
  return post<ApiMarginContract>(
    `/margin/contracts/${encodeURIComponent(String(id))}/return`,
    {},
  );
}

/** 8b.8 强制平仓记录 */
export async function fetchMarginLiquidations(): Promise<ApiMarginLiquidation[]> {
  const data = await get<{ list: ApiMarginLiquidation[] }>('/margin/liquidations');
  return data?.list ?? [];
}
