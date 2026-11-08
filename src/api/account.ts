/**
 * 开户 / 账户 / 交易权限接口
 */
import { del, get, post, put } from './client';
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
