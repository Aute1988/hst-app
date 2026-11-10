/**
 * 开户 / 账户 / 交易权限接口
 */
import { ApiError, del, get, post, put } from './client';
import { ApiErr } from './config';
import { toBack } from './codeAdapter';
import type {
  AccountStatus,
  BankCard,
  BankCardResult,
  IdentityResult,
  RiskResult,
  TradePermApplyResult,
  TradePermList,
  TradePermThreshold,
  UsdtAddress,
} from './types';

/* ------------------------------------------------------------------ *
 * 2.1 开户状态
 * ------------------------------------------------------------------ */

export function fetchAccountStatus(): Promise<AccountStatus> {
  return get<AccountStatus>('/account/status');
}

/* ------------------------------------------------------------------ *
 * 2.2 实名认证（步骤 0）
 * ------------------------------------------------------------------ */

export interface IdentityPayload {
  /** 开户市场：`cn` / `hk` / `us` */
  accountType: 'cn' | 'hk' | 'us';
  realName: string;
  idCard: string;
  /** 证件正面文件 ID（见 `files.ts`） */
  idFrontImageId: string;
  /** 证件反面文件 ID */
  idBackImageId: string;
  /** 美股账户必传：`护照` | `海外身份证` */
  docType?: string;
}

export function submitIdentity(payload: IdentityPayload) {
  return post<IdentityResult>('/account/identity', payload);
}

/* ------------------------------------------------------------------ *
 * 2.3 / 2.7 / 2.8 银行卡
 * ------------------------------------------------------------------ */

export interface BankCardPayload {
  holder: string;
  bank: string;
  branch: string;
  cardNo: string;
}

export function addBankCard(payload: BankCardPayload) {
  return post<BankCardResult>('/account/bank-cards', payload);
}

export function fetchBankCards(): Promise<{ list: BankCard[] }> {
  return get<{ list: BankCard[] }>('/account/bank-cards');
}

export function deleteBankCard(id: string) {
  return del(`/account/bank-cards/${encodeURIComponent(id)}`);
}

export function setDefaultBankCard(id: string) {
  return put(`/account/bank-cards/${encodeURIComponent(id)}/default`);
}

/* ------------------------------------------------------------------ *
 * 2.4 风险测评 + 资金密码（步骤 2）
 * ------------------------------------------------------------------ */

export function submitRiskAssessment(
  answers: string[],
  fundPassword: string,
) {
  return post<RiskResult>('/account/risk-assessment', { answers, fundPassword });
}

/* ------------------------------------------------------------------ *
 * 2.5 / 2.6 资金密码
 * ------------------------------------------------------------------ */

export function setFundPassword(oldPassword: string, newPassword: string) {
  return put<{ hasFundPassword: boolean }>('/account/fund-password', {
    oldPassword,
    newPassword,
  });
}

export function verifyFundPassword(password: string) {
  return post<{ valid: boolean }>('/account/fund-password/verify', { password });
}

/* ------------------------------------------------------------------ *
 * 2.8bis / 2.9bis 改密（1111 新增）
 * ------------------------------------------------------------------ */

/**
 * 重置资金密码（`POST /account/fund-password/reset`）—— 用**登录密码**验证。
 *
 * ⚠️ **后端接入（1111 新增）** —— 2026-11-11 实测：
 *   - `loginPassword` 正确 ⇒ ⚠️ **HTTP 500（HTML 错误页）**，但**密码其实已改成功**
 *     （随后 `POST /account/fund-password/verify` 用新密码校验返回 `valid:true`）；
 *   - `loginPassword` 错误 ⇒ `40102 登录密码错误`（正常业务码）。
 *
 * ⚠️⇒ 前端必须**容错**：捕获 500 后再 `verifyFundPassword(newPassword)` 复核，
 *    复核通过即视为成功（详见 `account.ts` 的 `resetFundPasswordSafe`）。
 */
export function resetFundPassword(loginPassword: string, newPassword: string) {
  return post<{ hasFundPassword: boolean }>('/account/fund-password/reset', {
    loginPassword,
    newPassword,
  });
}

/**
 * 重置资金密码 —— **容错版**（推荐前端使用）。
 *
 * 后端 500 时用 `POST /account/fund-password/verify` 复核新密码是否已生效。
 */
export async function resetFundPasswordSafe(
  loginPassword: string,
  newPassword: string,
): Promise<{ hasFundPassword: boolean; recovered: boolean }> {
  try {
    const d = await resetFundPassword(loginPassword, newPassword);
    return { hasFundPassword: d?.hasFundPassword ?? true, recovered: false };
  } catch (e) {
    // ⚠️ 后端 500 ⇒ 复核是否已生效
    try {
      const v = await verifyFundPassword(newPassword);
      if (v?.valid) return { hasFundPassword: true, recovered: true };
    } catch {
      /* 复核也失败 */
    }
    throw e;
  }
}

/**
 * 修改登录密码（`PUT /account/password`）—— 需**原密码**。
 *
 * ⚠️ **后端接入（1111 新增）** —— 2026-11-11 实测：
 *   - 原密码错误 ⇒ `40102 原登录密码错误`（正常业务码）；
 *   - 新旧相同 ⇒ `40001 新密码不能与原密码相同`；
 *   - 正确改密 ⇒ ⚠️ **HTTP 500（HTML 错误页）**，但**密码其实已改成功**
 *     （用新密码可登录、旧密码不可登录）。
 */
export function changeLoginPassword(oldPassword: string, newPassword: string) {
  return put<{ hasPassword: boolean }>('/account/password', {
    oldPassword,
    newPassword,
  });
}

/**
 * 修改登录密码 —— **容错版**（推荐前端使用）。
 *
 * ⚠️ 后端改密成功时返 **500（HTML 错误页）**，但密码**已生效**。
 *
 * ⇒ 复核方式：**用同一组参数再调一次**
 *   - 第二次返 `40102 原登录密码错误` ⇒ 说明**原密码已不再匹配** ⇒ 首次确实改成功了；
 *   - 第二次仍返 500 ⇒ 首次确实没生效 ⇒ 抛出原始错误。
 *
 * ⚠️ 为什么不用「重新登录」复核 —— 后端**同一账号再次登录会作废旧 token**
 *   （实测：旧 token 立即变 `40100`）⇒ 会把当前会话踢掉。
 */
export async function changeLoginPasswordSafe(
  oldPassword: string,
  newPassword: string,
): Promise<{ hasPassword: boolean; recovered: boolean }> {
  try {
    const d = await changeLoginPassword(oldPassword, newPassword);
    return { hasPassword: d?.hasPassword ?? true, recovered: false };
  } catch (e) {
    // ⚠️ 只有「响应解析失败 / HTTP 500」才需要复核（业务错误码直接抛）
    const isServer = e instanceof ApiError && e.code === -1;
    if (!isServer) throw e;
    try {
      await changeLoginPassword(oldPassword, newPassword);
      // ⚠️ 第二次居然成功了（后端偶发）⇒ 当作成功
      return { hasPassword: true, recovered: true };
    } catch (e2) {
      const code = e2 instanceof ApiError ? e2.code : -1;
      // ⚠️ `40102 原登录密码错误` ⇒ 原密码已失效 ⇒ 首次改密**已生效**
      if (code === ApiErr.PASSWORD) return { hasPassword: true, recovered: true };
      throw e;
    }
  }
}

/* ------------------------------------------------------------------ *
 * 2.9 / 2.10 USDT 地址
 * ------------------------------------------------------------------ */

export function fetchUsdtAddresses(): Promise<{ list: UsdtAddress[] }> {
  return get<{ list: UsdtAddress[] }>('/account/usdt-addresses');
}

export function addUsdtAddress(net: string, addr: string, remark?: string) {
  return post<{ addr: UsdtAddress }>('/account/usdt-addresses', {
    net,
    addr,
    remark,
  });
}

export function deleteUsdtAddress(id: string) {
  return del(`/account/usdt-addresses/${encodeURIComponent(id)}`);
}

export function setDefaultUsdtAddress(id: string) {
  return put(`/account/usdt-addresses/${encodeURIComponent(id)}/default`);
}

/* ------------------------------------------------------------------ *
 * 2bis. 交易权限
 * ------------------------------------------------------------------ */

/** 10.1 查询权限列表 */
export function fetchTradePermissions(): Promise<TradePermList> {
  return get<TradePermList>('/account/trade-permissions');
}

/** 10.2 查询某市场门槛 */
export function fetchTradePermThreshold(
  market: 'CN' | 'HK' | 'US',
): Promise<TradePermThreshold> {
  return get<TradePermThreshold>(
    `/account/trade-permissions/${encodeURIComponent(market)}/threshold`,
  );
}

/** 10.3 申请开通 */
export function applyTradePermission(market: 'CN' | 'HK' | 'US') {
  return post<TradePermApplyResult>('/account/trade-permissions/apply', {
    market,
  });
}

/** 10.4 撤销申请 */
export function cancelTradePermission(market: 'CN' | 'HK' | 'US') {
  return post<TradePermApplyResult>(
    `/account/trade-permissions/${encodeURIComponent(market)}/cancel`,
  );
}

/* ------------------------------------------------------------------ *
 * 交易辅助：下单前把前端代码转成后端格式
 * ------------------------------------------------------------------ */

/**
 * 把前端代码数组转成后端可接受的格式（供下单 / 委托等使用）。
 */
export function toBackendCode(code: string, market?: 'CN' | 'HK' | 'US'): string {
  return toBack(code, market);
}
