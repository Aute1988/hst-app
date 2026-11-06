/**
 * 交易权限（市场交易资格）—— 对应原型 `20261106.html` 的 `permOk()` / `PERM_CFG`
 *
 * ⚠️ **用户需求（本轮 · 开户与交易权限重构）**
 *
 * 1. **开户只开一个市场** —— 去掉「综合账户」，只能开 A股 / 港股 / 美股；
 *    开户成功后**该市场默认可交易**。
 * 2. **其他市场需另行申请**，门槛（累计净入金，**折合人民币**）按开户市场而定：
 *
 *    | 开户市场 | 申请 A股 | 申请 港股 | 申请 美股 |
 *    |---------|---------|----------|---------|
 *    | A股     |   —     |   30 万  |   50 万  |
 *    | 港股    |  30 万  |    —     |   50 万  |
 *    | 美股    |  30 万  |   50 万  |    —     |
 *
 *    ⚠️ 用户明确：**「按照文字的设计做，不统一的」** —— 上表按需求字面实现。
 * 3. **开户只能开一次** —— 已开户后不能再进开户流程；
 *    退出登录后回到未开户状态（开户绑定账户）。
 *
 * ⇒ 交易校验：三个市场**统一**要求权限状态为 `'on'`
 *    （`'none'` 未开通 / `'applying'` 审核中 都不算）。
 */
import type { MarketKey } from '../types/market';

/** 开户类型（只开单一市场） */
export type OpenMkt = 'cn' | 'hk' | 'us';

/** 开户类型 → 交易市场 */
export const OPEN_MKT: Record<OpenMkt, MarketKey> = { cn: 'CN', hk: 'HK', us: 'US' };

/** 开户类型中文名 */
export const OPEN_MKT_LABEL: Record<OpenMkt, string> = { cn: 'A股账户', hk: '港股账户', us: '美股账户' };

/** 市场中文名 —— 对应原型 `PERM_CFG[m].name` */
export const PERM_MKT_NAME: Record<MarketKey, string> = {
  CN: 'A股',
  HK: '港股',
  US: '美股',
};

/**
 * 权限门槛表 —— **累计净入金（折合人民币）**
 *
 * ⚠️ 按用户需求字面实现（不统一）：
 *   - 开 A股  → 港股 30 万、美股 50 万
 *   - 开 港股 → A股 30 万、美股 50 万
 *   - 开 美股 → A股 30 万、港股 50 万
 *
 * 值 `0` 表示**该市场即开户市场，开户即默认开通**（无需申请）。
 */
export const PERM_NEED: Record<OpenMkt, Record<MarketKey, number>> = {
  cn: { CN: 0, HK: 300000, US: 500000 },
  hk: { CN: 300000, HK: 0, US: 500000 },
  us: { CN: 300000, HK: 500000, US: 0 },
};

/** 权限状态表结构（与 `useAppStore` 的 `TradePermMap` 对齐，此处不重复定义以免循环依赖） */
type PermMapLike = Partial<Record<MarketKey, 'none' | 'applying' | 'on'>>;

/**
 * 某市场的开通门槛（累计净入金 · 人民币）。
 *
 * @param openMkt 开户市场
 * @param mkt 目标市场
 */
export function permNeed(openMkt: OpenMkt | undefined, mkt: MarketKey): number {
  return PERM_NEED[openMkt ?? 'cn'][mkt];
}

/**
 * 该市场是否已开通交易权限。
 *
 * ⚠️ 三个市场**统一**判定（不再是「A股默认开通」）：
 *    必须状态为 `'on'`。
 *
 * @param mkt 市场（CN / HK / US）
 * @param perms 权限状态表（`useAppStore.account.tradePerms`）
 */
export function permOk(mkt: MarketKey, perms?: PermMapLike): boolean {
  return perms?.[mkt] === 'on';
}

/**
 * 「权益不足」提示文案。
 *
 * 例：`港股交易权益不足，请先申请开通`
 */
export function permDeniedText(mkt: MarketKey): string {
  return `${PERM_MKT_NAME[mkt]}交易权益不足，请先申请开通`;
}
