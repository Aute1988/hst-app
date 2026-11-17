/**
 * 资金 / 费率 —— **全部来自后端接口**。
 *
 * ⚠️ **2026-11-12：mock 已彻底删除** —— 本文件不再有任何写死的演示数据，
 *    所有数值由 `src/api/remoteCache.ts` 在拉到后端数据后**原地写入**。
 */
import type { MarketKey } from '../types/market';
import { toMs } from '../utils/format';

/* ------------------------------------------------------------------ *
 * 币种
 * ------------------------------------------------------------------ */

export const CURRENCIES = ['CNY', 'HKD', 'USD'] as const;
export type Currency = (typeof CURRENCIES)[number];


/** 币种与市场对应：CNY → A股，HKD → 港股，USD → 美股 */
export const CURRENCY_MARKET: Record<Currency, MarketKey> = {
  CNY: 'CN',
  HKD: 'HK',
  USD: 'US',
};

/* ------------------------------------------------------------------ *
 * 余额（各币种）
 * ------------------------------------------------------------------ */

/**
 * 钱包余额 —— **严格照搬原型 `index.html` 的 `WAL()`**
 *
 * ```js
 * function WAL(){
 *   if(!FS.wal){
 *     FS.wal = FS.cash!=null ? {CNY:0,HKD:+FS.cash||0,USD:0}
 *                            : {CNY:20000,HKD:25000,USD:3000};
 *     fsave();
 *   }
 *   return FS.wal;
 * }
 * ```
 *
 * 默认（全新用户）= `{CNY:20000, HKD:25000, USD:3000}`；
 * USDT 复用 USD 余额（原型 `walCur(c) = c==='USDT' ? 'USD' : c`）。
 */
/**
 * ⚠️ **后端接入** —— 余额与持仓改为**可变**，
 *    由 `src/api/remoteCache.ts` 在拉取后端数据后**原地覆盖**，
 *    ⇒ 页面里原有的 `WALLET` / `HOLDINGS` 读取**零改动**即拿到真实数据。
 *
 * ⚠️ **2026-11-12：默认不再伪造余额** ——
 *    之前默认值是原型演示值 `{CNY:20000, HKD:25000, USD:3000}`，
 *    未登录时后端 `/fund/wallet` 返回 401 ⇒ 页面上会显示**假的 2 万现金**。
 *    ⇒ 现在默认为 **0**（审计模式 `?audit=1` 保留原型基线）。
 */
export const WALLET: Record<Currency, number> = { CNY: 0, HKD: 0, USD: 0 };

/**
 * ⚠️ **USDT 钱包（2026-11-12 新增）**
 *
 * 后端 `GET /fund/wallet` 返回**独立的 USDT 钱包**（实测 4 个币种：
 * HKD / USD / CNY / USDT），而 `WALLET` 只有 3 个币种
 * ⇒ 原实现把 USDT 余额直接丢弃（提现 / 兑换页显示 USDT 可用 0）。
 *
 * ⇒ USDT 余额单独存这里，**不与 USD 合并**（两者汇率接近但余额不同）。
 * 由 `src/api/remoteCache.ts` 的 `applyRemoteWallet()` 原地写入。
 *
 * ⚠️ 用**对象**而非 `let` 导出 —— ES 模块的 `let` 是**只读绑定**，
 *   外部无法重新赋值 ⇒ 用 `{ v }` 让外部改 `.v` 即可。
 */
export const WALLET_USDT = { v: 0 };

/** 原型 `walCur()` —— USDT 复用 USD 钱包 */
export const WALLET_CUR = (c: 'CNY' | 'HKD' | 'USD' | 'USDT'): Currency =>
  c === 'USDT' ? 'USD' : (c as Currency);

/**
 * ⚠️ **取某币种的可用余额** —— 后端给的是**独立的 USDT 钱包**，
 *   不能再用 `WALLET[WALLET_CUR('USDT')]`（那会读到 USD 余额）。
 *
 * @param c 币种
 * @returns 可用余额（后端 `available`，非 `total`）
 */
export function walletAvailable(c: 'CNY' | 'HKD' | 'USD' | 'USDT'): number {
  if (c === 'USDT') return WALLET_USDT.v;
  return WALLET[c];
}

/**
 * ⚠️ **余额口径 —— 严格照搬原型 `WAL()`**
 *
 * 原型的「资产」页（`F.我的资金` / `63_我的资金.html`）的
 * **现金 = `walTotal(cur)`（三币种总额按汇率换算）**，不是单一币种余额：
 *   - HKD：`20000×1.08 + 25000×1 + 3000×7.78` ÷ 1 = **69,940.00**
 *   - 与金标页 `63_我的资金.html` 的 `现金 69,940.00` 完全一致 ✅
 *
 *   故**不要**在这里写死各币种的「总资产 / 持仓市值」——
 *   它们是 `HOLD[]` + 汇率实时换算出来的（见 `walletTotal` / `holdingRate`）。
 */

/* ------------------------------------------------------------------ *
 * 持仓（用于「我的资金」与「我的订单」）
 * ------------------------------------------------------------------ */

export interface HoldingItem {
  code: string;
  name: string;
  market: MarketKey;
  qty: number;
  /** 成本价 */
  cost: number;
  /**
   * ⭐ **后端现价**（2026-11-17）—— `GET /fund/positions` 直接给的 `currentPrice`。
   *
   * ⚠️ **为什么必须存**：
   * 持仓标的可能**不在行情表里**（新股 / 配售 / 停牌 / 行情源没覆盖）
   * ⇒ 前端 `findQuote()` 查不到 ⇒ 现价 0 ⇒ 市值/盈亏全 0
   * ⇒ **用户看到「有持仓行但全是 0」**。
   *
   * ⇒ 现价来源优先级：
   *   ① 实时行情（`useLiveQuote`）② 后端 `currentPrice` ③ 行情表 `findQuote()`
   */
  price?: number;
  /** 后端算好的持仓市值（`marketValue`） */
  marketValue?: number;
  /** 后端算好的持仓盈亏（`profit`） */
  profit?: number;
  /** 后端算好的持仓盈亏比例（`profitPct`） */
  profitPct?: number;
  /** 后端算好的当日盈亏（`dayProfit`） */
  dayProfit?: number;
  /** 后端算好的当日盈亏比例（`dayProfitPct`） */
  dayProfitPct?: number;
  /** 后端昨收（`prevClose` / 由 `currentPrice` 与 `dayProfit` 反推不了则 undefined） */
  prev?: number;
}

/**
 * ⚠️ **后端接入** —— 持仓列表（**可变**）。
 *
 * 由 `src/api/remoteCache.ts` 在拉取 `GET /fund/positions` 后**原地覆盖**，
 * ⇒ 页面里原有的 `HOLDINGS` 读取**零改动**即拿到真实数据。
 *
 * ⚠️ **2026-11-12：默认不再伪造持仓** ——
 *    之前默认值是 6 只原型演示持仓（茅台 / 宁德 / 腾讯 / 小米 / 英伟达 / 特斯拉），
 *    未登录时后端 `/fund/positions` 返回 401 ⇒ 页面上显示的是**假的持仓组合**。
 *    ⇒ 现在默认为 **空数组**（审计模式 `?audit=1` 保留原型基线）。
 */
export const HOLDINGS: HoldingItem[] = [];

/**
 * 钱包总额（换算到目标币种）—— 原型 `walTotal()`
 *
 * ```js
 * const walTotal = cur =>
 *   Object.entries(WAL()).reduce((a,[k,v]) => a + v * FXR[k], 0) / FXR[cur];
 * ```
 */
export function walletTotal(cur: Currency): number {
  return (
    (WALLET.CNY * FXR.CNY + WALLET.HKD * FXR.HKD + WALLET.USD * FXR.USD) /
    FXR[cur]
  );
}

/**
 * 持仓换算汇率 —— 原型 `asTab` 内的 `rate`
 *
 * ```js
 * const rate = k => FXR[{HK:'HKD',US:'USD',CN:'CNY'}[Q[k].mkt]] / FXR[cur];
 * ```
 */
export function holdingRate(mkt: MarketKey, cur: Currency): number {
  const curOfMkt: Record<MarketKey, Currency> = { CN: 'CNY', HK: 'HKD', US: 'USD' };
  return FXR[curOfMkt[mkt]] / FXR[cur];
}

/* ------------------------------------------------------------------ *
 * 资金版本号（响应式）
 * ------------------------------------------------------------------ */

/**
 * ⚠️ **资金数据版本号**（2026-11-12）。
 *
 * `applyRemoteWallet()` / `applyRemotePositions()` / `applyRemoteRates()`
 * 会**原地改写** `WALLET` / `HOLDINGS` / `FXR`，
 * 但组件的 `useMemo` 若只依赖 `[cur]` 等不随资金变化的量，
 * ⇒ 后端资金到达后 **memo 不重算** ⇒ 页面仍显示旧（空）数据。
 *
 * ⇒ 把本 Hook 的版本号加进 `useMemo` 依赖数组即可。
 */
let fundsVersion = 0;
const fundsListeners = new Set<() => void>();

/** 资金数据变更时递增版本号并通知订阅者 */
export function bumpFundsVersion(): void {
  fundsVersion += 1;
  fundsListeners.forEach((l) => l());
}

/** 订阅资金数据变化 */
export function subscribeFunds(cb: () => void): () => void {
  fundsListeners.add(cb);
  return () => {
    fundsListeners.delete(cb);
  };
}

/** 读取当前资金数据版本号 */
export function getFundsVersion(): number {
  return fundsVersion;
}

/* ------------------------------------------------------------------ *
 * 冻结金额（后端 `wallets[].frozen`）
 * ------------------------------------------------------------------ */

/**
 * ⚠️ **2026-11-14 P2-2 新增** —— 各币种的**冻结金额**。
 *
 * 后端 `GET /fund/wallet` 返回 `wallets[].frozen`（挂单冻结的资金）
 *   ⇒ 原型 `thWithdrawable(cur, cash)`：
 *   ```js
 *   function thWithdrawable(cur,cash){
 *     const fz=S.orders.filter(o=>(o.st==='待审核'||o.st==='已报')&&!/卖|还券/.test(o.t))
 *       .reduce((a,o)=>{...},0);
 *     return Math.max(0,cash-fz)
 *   }
 *   ```
 *   ⇒ **可取资金 = 可用资金 − 在途买单占用**。
 *
 * ⚠️ 之前 RN 的 `withdrawable` 直接等于 `available` ⇒ **完全没扣冻结**
 *   ⇒ 用户看到「可取 25000」，实际提现时后端会拒 ⇒ 数字不可信。
 *
 * ⇒ 现在直接用后端的 `frozen`（比前端自己累加委托更准 —— 后端才是资金真相）。
 *
 * ⚠️ 用**对象**而非 `let` 导出（ES 模块 `let` 是只读绑定）。
 */
export const WALLET_FROZEN: Record<Currency, number> = { CNY: 0, HKD: 0, USD: 0 };

/**
 * ⚠️ **2026-11-14 P2-2** —— 取某币种的**可取金额**（已扣冻结）。
 *
 * @param c 币种
 * @returns `max(0, available − frozen)`
 */
export function walletWithdrawable(c: 'CNY' | 'HKD' | 'USD' | 'USDT'): number {
  const avail = walletAvailable(c);
  if (c === 'USDT') return Math.max(0, avail);
  return Math.max(0, avail - (WALLET_FROZEN[c] ?? 0));
}

/* ------------------------------------------------------------------ *
 * ⭐ **v2.8：T+1 交收（在途资金 / 锁定持仓）**
 * ------------------------------------------------------------------ */

/**
 * ⭐ **v2.8 新增** —— 各币种的 **T+1 在途资金**（已卖出但尚未交收）。
 *
 * ⚠️ 后端 `GET /fund/wallet` 的 `wallets[].pendingSettle`：
 *   这笔钱**既不在 `available` 也不在 `frozen`**，只在台账里
 *   ⇒ 不显示的话用户会以为钱「凭空消失」了。
 *
 * 例：卖出港股当天资金 T+2 才交收（后端 `rules.HK.fundDays = 2`）。
 */
export const WALLET_PENDING_SETTLE: Record<Currency, number> = {
  CNY: 0,
  HKD: 0,
  USD: 0,
};

/**
 * ⭐ **v2.8 新增** —— 各币种在途资金的**交收时间**（毫秒时间戳，`0` = 无在途）。
 */
export const WALLET_SETTLE_AT: Record<Currency, number> = { CNY: 0, HKD: 0, USD: 0 };

/**
 * ⭐ **v2.8 新增** —— 取某币种的**在途交收金额**。
 */
export function walletPendingSettle(c: 'CNY' | 'HKD' | 'USD' | 'USDT'): number {
  if (c === 'USDT') return 0;
  return WALLET_PENDING_SETTLE[c] ?? 0;
}

/**
 * ⭐ **v2.8 新增** —— 各市场的 **T+1 交收规则**（来自 `GET /fund/settle` 的 `rules`）。
 *
 * 实测值：
 * ```json
 * { "CN": { "posDays": 1, "fundDays": 1 },
 *   "HK": { "posDays": 0, "fundDays": 2 },
 *   "US": { "posDays": 0, "fundDays": 1 } }
 * ```
 * - `posDays` = 持仓 T+N（**A股 T+1**，港股/美股 T+0 当日可卖）
 * - `fundDays` = 资金 T+N 交收（**港股资金 T+2**）
 */
export const SETTLE_RULES: Record<string, { posDays: number; fundDays: number }> = {};

/**
 * ⭐ **v2.8 新增** —— 持仓的 **T+1 锁定信息**（来自 `GET /fund/positions`）。
 *
 * A 股 T+1：当日买入的股票当日**不能卖** ⇒ 需要在持仓行上提示。
 */
export interface HoldingLock {
  /** T+1 锁定股数 */
  lockedQty: number;
  /** 解锁时间（毫秒时间戳） */
  unlockAt: number | null;
  /** 解锁日期（`YYYY-MM-DD`） */
  unlockDate: string | null;
}

/** 持仓 T+1 锁定信息（按 code 索引） */
export const HOLDING_LOCKS: Record<string, HoldingLock> = {};

/**
 * ⭐ **v2.8 新增** —— 币种 → 市场（用于查交收规则）。
 */
const CUR_MARKET: Record<string, string> = { CNY: 'CN', HKD: 'HK', USD: 'US' };

/**
 * ⭐ **v2.8 新增** —— 取某币种的**资金交收规则文案**（如「港股资金 T+2」）。
 *
 * 数据来自 `GET /fund/settle` 的 `rules`：
 * ```json
 * { "CN": { "posDays": 1, "fundDays": 1 },
 *   "HK": { "posDays": 0, "fundDays": 2 },
 *   "US": { "posDays": 0, "fundDays": 1 } }
 * ```
 */
export function settleRuleText(c: 'CNY' | 'HKD' | 'USD' | 'USDT'): string {
  const m = CUR_MARKET[c];
  if (!m) return '';
  const r = SETTLE_RULES[m];
  if (!r) return '';
  const days = r.fundDays ?? 0;
  const marketName = m === 'CN' ? 'A股' : m === 'HK' ? '港股' : '美股';
  return `${marketName}资金 T+${days}`;
}

/* ------------------------------------------------------------------ *
 * 收款通道（银行）
 * ------------------------------------------------------------------ */

export interface DepositChannel {
  id: string;
  label: string;
  bank: string;
  accountName: string;
  /**
   * ⚠️ **完整收款账号** —— 后端 `accountNo` 原样。
   *
   * ⚠️ **2026-11-12 修复（P0）** —— 原字段是 `accountPrefix`（账号前缀），
   *   页面又拼了 `-${org}88` ⇒ 拼出**无效账号**。
   *   ⇒ 后端给的 `accountNo` 本身已是完整账号（实测 `012-345-678900-012-8800000012`），
   *     直接展示，不再拼接。
   */
  accountNo: string;
  swift: string;
  /** 到账时间说明（后端字段 `arrivalTime`） */
  arrival: string;
}

/**
 * ⚠️ **2026-11-12：已删除静态收款通道 `DEPOSIT_CHANNELS`**。
 *
 * 原型写死的 4 个通道（中银香港 / 汇丰 / 招商永隆 / 渣打）含**虚构的银行账号前缀**
 * ⇒ 用户照着转账会把钱打进**不存在的账户** ⇒ **严重资金风险**。
 *
 * ⇒ 现在**只认后端** `GET /fund/deposit-channels` 下发的通道与账号。
 */

/* ------------------------------------------------------------------ *
 * USDT 充值
 * ------------------------------------------------------------------ */

export const USDT_NETWORKS = ['TRC20', 'ERC20'] as const;
export type UsdtNetwork = (typeof USDT_NETWORKS)[number];

/**
 * ⚠️ **2026-11-12：已删除静态 USDT 充值地址 `USDT_DEPOSIT_INFO`**。
 *
 * 原型地址是**占位地址** ⇒ 用户打过去会**永久丢失 USDT**。
 * ⇒ 现在**只认后端** `GET /fund/usdt-deposit-config` 下发的地址。
 */

/** USDT 提现手续费 */
export const USDT_WITHDRAW_FEE: Record<UsdtNetwork, number> = {
  TRC20: 1,
  ERC20: 5,
};

/** 提现最低金额 */
export const USDT_WITHDRAW_MIN = 10;

/* ------------------------------------------------------------------ *
 * 汇率（货币兑换，1 单位 from = rate 单位 to）
 * ------------------------------------------------------------------ */

/**
 * 汇率（货币兑换，1 单位 from = rate 单位 to）
 *
 * ⚠️ **严格照搬原型 `index.html` 的 `FXR`**：
 * ```js
 * const FXR={HKD:1,USD:7.78,CNY:1.08,USDT:7.77};
 * ```
 * 原型换算：`rate(from,to) = FXR[from] / FXR[to]`
 * —— 例如 HKD→USD = 1 / 7.78 = 0.128534…（展示时 `toFixed(4)` = 0.1285）。
 *
 * ❗ 不能直接把比值写死为 0.1285 —— 那会让 10000 HKD 兑成 1285.00，
 *    而原型是 `money(10000 * 1/7.78)` = **1,285.35**。
 */
export const FXR: Record<'CNY' | 'HKD' | 'USD' | 'USDT', number> = {
  HKD: 1,
  USD: 7.78,
  CNY: 1.08,
  USDT: 7.77,
};

/** 原型换算：`FXR[from] / FXR[to]` */
export function fxRate(from: Currency | 'USDT', to: Currency | 'USDT'): number {
  return FXR[from] / FXR[to];
}

/**
 * ⚠️ 用户需求 2：货币兑换支持**兑换成 USDT**。
 *
 * 原型 `FXR` 里已有 `USDT: 7.77`（1 USDT ≈ 7.77 CNY），但 `CURRENCIES`
 * 只暴露了 CNY / HKD / USD ⇒ 兑换页选不到 USDT。
 * 这里单独给出兑换页的币种列表（含 USDT），
 * 且 USDT 复用 USD 钱包余额（原型 `walCur(c) = c==='USDT' ? 'USD' : c`）。
 */
export const EXCHANGE_CURRENCIES = ['HKD', 'USD', 'CNY', 'USDT'] as const;
export type ExchangeCurrency = (typeof EXCHANGE_CURRENCIES)[number];

/** 原型账户（账户划转用） */
export const SUB_ACCOUNTS = ['证券账户', '融资账户', '期权账户'] as const;
export type SubAccount = (typeof SUB_ACCOUNTS)[number];

/**
 * ⚠️ **2026-11-12：已删除假的子账户余额**。
 *
 * 之前写死 `证券账户: 25000` ⇒ 未登录时页面上会显示**根本不存在的 2.5 万余额**。
 * ⇒ 子账户余额应来自后端 `GET /fund/accounts`（若有）；未接入前一律为 0。
 */
export const SUB_ACCOUNT_BALANCE: Record<SubAccount, number> = {
  证券账户: 0,
  融资账户: 0,
  期权账户: 0,
};

/* ------------------------------------------------------------------ *
 * 费用明细
 * ------------------------------------------------------------------ */

export interface FeeItem {
  name: string;
  amount: number;
}

export interface FeeRecord {
  id: string;
  code: string;
  name: string;
  market: MarketKey;
  side: 'buy' | 'sell';
  qty: number;
  price: number;
  amount: number;
  /** 成交时间（演示） */
  time: string;
  /** 日期分组 */
  date: string;
  fees: FeeItem[];
}

const FEE_CN = {
  commission: 0.00025,
  minCommission: 5,
  stamp: 0.0005,
  transfer: 0.00001,
};

const FEE_HK = {
  commission: 0.0003,
  minCommission: 3,
  platform: 15,
  stamp: 0.001,
  trading: 0.00565,
  sfc: 0.0027,
  frc: 0.00015,
  settlement: 0.002,
};

const FEE_US = {
  commissionPerShare: 0.0049,
  minCommission: 0.99,
  platformPerShare: 0.005,
  exchangePerShare: 0.0003,
  sec: 0.0000278,
  taf: 0.000166,
};

/** 计算 A股费用 */
export function calcCnFees(amount: number, side: 'buy' | 'sell'): FeeItem[] {
  const commission = Math.max(amount * FEE_CN.commission, FEE_CN.minCommission);
  const transfer = amount * FEE_CN.transfer;
  const items: FeeItem[] = [
    { name: '佣金', amount: commission },
    { name: '过户费', amount: transfer },
    { name: '经手费', amount: amount * 0.0000342 },
  ];
  if (side === 'sell') items.push({ name: '印花税', amount: amount * FEE_CN.stamp });
  return items;
}

/** 计算港股费用 */
export function calcHkFees(amount: number): FeeItem[] {
  const commission = Math.max(amount * FEE_HK.commission, FEE_HK.minCommission);
  return [
    { name: '佣金', amount: commission },
    { name: '平台使用费', amount: FEE_HK.platform },
    { name: '印花税', amount: amount * FEE_HK.stamp },
    { name: '交易费', amount: amount * FEE_HK.trading },
    { name: '证监会征费', amount: amount * FEE_HK.sfc },
    { name: '会财局征费', amount: amount * FEE_HK.frc },
    { name: '结算费', amount: amount * FEE_HK.settlement },
  ];
}

/** 计算美股费用 */
export function calcUsFees(qty: number, side: 'buy' | 'sell'): FeeItem[] {
  const items: FeeItem[] = [
    { name: '佣金', amount: Math.max(qty * FEE_US.commissionPerShare, FEE_US.minCommission) },
    { name: '平台费', amount: qty * FEE_US.platformPerShare },
    { name: '交收费', amount: qty * FEE_US.exchangePerShare },
  ];
  if (side === 'sell') {
    items.push({ name: 'SEC 费', amount: qty * FEE_US.sec });
    items.push({ name: 'TAF 费', amount: qty * FEE_US.taf });
  }
  return items;
}

/** 演示费率说明（页面底部提示） */
/**
 * 费用说明脚注
 *
 * ⚠️ **必须带「（演示）」前缀** —— 原型 `index.html` L2098 / `65_费用明细.html` L14
 *    的 `.fnote` 原文为「**收费标准（演示）**：A股 佣金 0.025%…」。
 *    漏掉「（演示）」会被原型对比审计判为**文案不一致**（缺 1 / 多 1）。
 */
export const FEE_RATE_NOTE =
  '收费标准（演示）：A股 佣金 0.025%（最低 5 元）、印花税 0.05%（仅卖出）、过户费 0.001%；' +
  '港股 佣金 0.03%（最低 3 港元）、平台费 15 港元/笔、印花税 0.1%、交易费、证监会征费、结算费；' +
  '美股 佣金 0.0049 美元/股（最低 0.99）、平台费 0.005 美元/股、交收费，卖出另收 SEC 费与 TAF';

/* ------------------------------------------------------------------ *
 * 原型精确费率计算 —— 对应 `index.html` 的 `feeCalc`
 * ------------------------------------------------------------------ */

/** 原型 `r2` —— 四舍五入到 2 位 */
const r2 = (v: number) => Math.round(v * 100) / 100;

/** 原型 `cap(v, lo, hi)` —— 上下限钳制 */
const cap = (v: number, lo?: number, hi?: number) =>
  Math.min(hi ?? 1e18, Math.max(lo ?? 0, v));

export interface FeeCalcResult {
  /** 逐项费用 */
  items: FeeItem[];
  /** 合计 */
  total: number;
  /** 成交额 */
  amt: number;
  /** 结算币种 */
  cur: Currency;
}

/**
 * 原型 `feeCalc(mkt, side, p, n)` —— **逐项先四舍五入，再累加**。
 *
 * ```js
 * function feeCalc(mkt,side,p,n){
 *   const amt=p*n, sell=/卖|还券/.test(side), I=[];
 *   if(mkt==='CN'){I.push(['佣金',cap(amt*.00025,5)]);if(sell)I.push(['印花税',amt*.0005]);
 *                  I.push(['过户费',amt*.00001]);I.push(['经手费',amt*.0000341])}
 *   else if(mkt==='HK'){I.push(['佣金',cap(amt*.0003,3)]);I.push(['平台使用费',15]);
 *                  I.push(['印花税',Math.ceil(amt*.001)]);I.push(['交易费',cap(amt*.0000565,.01)]);
 *                  I.push(['证监会征费',cap(amt*.000027,.01)]);I.push(['会财局征费',amt*.0000015]);
 *                  I.push(['结算费',cap(amt*.00002,2,100)])}
 *   else{I.push(['佣金',cap(n*.0049,.99,amt*.005)]);I.push(['平台费',cap(n*.005,1,amt*.005)]);
 *        I.push(['交收费',n*.003]);
 *        if(sell){I.push(['证监会费(SEC)',cap(amt*.0000278,.01)]);I.push(['交易活动费(TAF)',cap(n*.000166,.01,8.3)])}}
 *   const items=I.map(([k,v])=>[k,r2(v)]);
 *   return{items,total:r2(items.reduce((a,x)=>a+x[1],0)),amt,cur:MK_CUR[mkt]}}
 * ```
 */
export function calcFees(
  mkt: MarketKey,
  side: string,
  price: number,
  qty: number,
): FeeCalcResult {
  const amt = price * qty;
  const sell = /卖|还券/.test(side);
  const rows: [string, number][] = [];

  if (mkt === 'CN') {
    rows.push(['佣金', cap(amt * 0.00025, 5)]);
    if (sell) rows.push(['印花税', amt * 0.0005]);
    rows.push(['过户费', amt * 0.00001]);
    rows.push(['经手费', amt * 0.0000341]);
  } else if (mkt === 'HK') {
    rows.push(['佣金', cap(amt * 0.0003, 3)]);
    rows.push(['平台使用费', 15]);
    rows.push(['印花税', Math.ceil(amt * 0.001)]);
    rows.push(['交易费', cap(amt * 0.0000565, 0.01)]);
    rows.push(['证监会征费', cap(amt * 0.000027, 0.01)]);
    rows.push(['会财局征费', amt * 0.0000015]);
    rows.push(['结算费', cap(amt * 0.00002, 2, 100)]);
  } else {
    rows.push(['佣金', cap(qty * 0.0049, 0.99, amt * 0.005)]);
    rows.push(['平台费', cap(qty * 0.005, 1, amt * 0.005)]);
    rows.push(['交收费', qty * 0.003]);
    if (sell) {
      rows.push(['证监会费(SEC)', cap(amt * 0.0000278, 0.01)]);
      rows.push(['交易活动费(TAF)', cap(qty * 0.000166, 0.01, 8.3)]);
    }
  }

  const items: FeeItem[] = rows.map(([name, v]) => ({ name, amount: r2(v) }));
  const total = r2(items.reduce((a, x) => a + x.amount, 0));
  const cur: Currency = mkt === 'CN' ? 'CNY' : mkt === 'HK' ? 'HKD' : 'USD';
  return { items, total, amt, cur };
}

/**
 * 原型 `feeSeed()` —— 演示成交记录（固定 6 笔）。
 *
 * ```js
 * FS.feeDemo=[
 *   ['买入','贵州茅台','600519',1450.2,10,3.2],
 *   ['卖出','宁德时代','300750',395.4,100,2.1],
 *   ['买入','腾讯控股','00700',598.5,200,2.6],
 *   ['卖出','小米集团-W','01810',51.8,1000,1.4],
 *   ['买入','英伟达','NVDA',182.4,50,1.8],
 *   ['卖出','特斯拉','TSLA',452.1,10,.7]
 * ].map(([t,name,code,p,n,day],i)=>({id:'demo'+i,t,name,code,p,n,st:'已成交',ts:d-day*864e5}));
 * ```
 *
 * ⚠️ `day` 是**距今天数**（可为小数）→ 时间戳 = `now - day * 864e5`。
 */
export interface FeeSeedRow {
  id: string;
  /** 买卖方向（'买入' / '卖出'） */
  t: string;
  name: string;
  code: string;
  p: number;
  n: number;
  /** 距今天数 */
  day: number;
}

export const FEE_SEED: FeeSeedRow[] = [];

/** 原型 `hms(ts)` —— `HH:mm:ss` */
export function hms(ts: number): string {
  /** ⚠️ 后端返回**秒级**时间戳 ⇒ 需归一到毫秒，否则显示 1970 年 */
  const __ms = toMs(ts);
  /** ⚠️ 后端时间戳异常（年份×1000 / 纯年份）⇒ 显示 `--` 而不是 1970 年 */
  if (!__ms) return '--';
  const d = new Date(__ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/** 原型 `new Date(ts).toLocaleDateString('zh-CN',{month:'2-digit',day:'2-digit'})` → `MM/DD` */
export function mdSlash(ts: number): string {
  /** ⚠️ 后端返回**秒级**时间戳 ⇒ 需归一到毫秒，否则显示 1970 年 */
  const __ms = toMs(ts);
  /** ⚠️ 后端时间戳异常（年份×1000 / 纯年份）⇒ 显示 `--` 而不是 1970 年 */
  if (!__ms) return '--';
  const d = new Date(__ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getMonth() + 1)}/${p(d.getDate())}`;
}

/* ------------------------------------------------------------------ *
 * 活动
 * ------------------------------------------------------------------ */

export interface ActivityItem {
  id: string;
  title: string;
  desc: string;
  deadline: string;
  /** 渐变色 */
  colors: [string, string];
  /** 是否已参与 */
  joined: boolean;
}

export const ACTIVITIES: ActivityItem[] = [];

/* ------------------------------------------------------------------ *
 * 在线客服：快捷问题与智能回复
 * ------------------------------------------------------------------ */

export const QUICK_QUESTIONS: string[] = [];

export const FAQ_ENTRIES: { q: string; a: string }[] = [];

/**
 * 智能客服回复（按关键字匹配）—— 严格对齐原型 `index.html:1916` 的 `KB`
 *
 * ```js
 * const KB={
 *   开户:'在「开户」页点击立即开户，准备好身份证，按指引填写信息、上传证件并完成风险测评，最快 3 分钟提交。',
 *   入金:'可在「我的 → 资金存入」查看收款账户，支持港币、美元、人民币，工作日约 1~2 小时到账。',
 *   时间:'港股 9:30-12:00、13:00-16:00；美股 21:30-04:00（夏令时提前 1 小时）；A股 9:30-11:30、13:00-15:00。',
 *   手续费:'港股佣金 0.03%（最低 3 港元），美股 0.0049 美元/股（最低 0.99 美元），新开户享 30 天免佣。',
 *   密码:'可在登录页点击「忘记密码」，通过手机验证码重置。',
 *   新股:'进入「市场 → 新股IPO」选择可认购新股，支持现金和融资认购。'
 * };
 * ```
 *
 * 原型 `chatSend` 的匹配逻辑：`Object.keys(KB).find(k => t.includes(k))`
 * —— 即按 `开户 / 入金 / 时间 / 手续费 / 密码 / 新股` 的**包含关系**依次命中，
 * 第一个命中的键生效；未命中时返回兜底文案。
 */
export const CUSTOMER_KB: { key: string; reply: string }[] = [];

/**
 * ⚠️ **2026-11-12：已删除本地关键词匹配客服 `botReply()`**。
 *
 * 之前内置了一份「开户 / 入金 / 时间 / 手续费 / 密码 / 新股」的关键词表，
 * ⇒ 用户问什么都能得到一段**本地编造的**回答，无法判断后端客服接口是否正常。
 *
 * ⇒ 现在智能客服**只走后端接口**（见 `CustomerServiceScreen`），
 *    后端不可用时显示**明确的错误提示**，不冒充客服回答。
 */

