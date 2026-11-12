/**
 * 资金 / 费率 / 订单 演示数据
 *
 * 与 `src/data/quotes.ts` 保持一致的口径：全部为演示数据，接入真实接口后整体替换。
 */
import type { MarketKey } from '../types/market';
import { withMock } from '../utils/mock';
import { isAuditMode } from '../utils/audit';
import {
  MOCK_ACTIVITIES,
  MOCK_CUSTOMER_KB,
  MOCK_FAQ_ENTRIES,
  MOCK_HOLDINGS,
  MOCK_FEE_SEED,
} from './mockData';

/* ------------------------------------------------------------------ *
 * 币种
 * ------------------------------------------------------------------ */

export const CURRENCIES = ['CNY', 'HKD', 'USD'] as const;
export type Currency = (typeof CURRENCIES)[number];

/**
 * ⚠️ **审计模式**（`?audit=1`）—— 保留原型演示数据作为 1:1 比对基线。
 *
 * 正常运行时**一律以后端接口为准**（未登录 / 接口无数据 ⇒ 显示空状态）。
 */
const AUDIT = isAuditMode();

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
export const WALLET: Record<Currency, number> = AUDIT
  ? { CNY: 20000, HKD: 25000, USD: 3000 }
  : { CNY: 0, HKD: 0, USD: 0 };

/** 原型 `walCur()` —— USDT 复用 USD 钱包 */
export const WALLET_CUR = (c: 'CNY' | 'HKD' | 'USD' | 'USDT'): Currency =>
  c === 'USDT' ? 'USD' : (c as Currency);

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
export const HOLDINGS: HoldingItem[] = AUDIT
  ? withMock(MOCK_HOLDINGS, [
      { code: '600519', name: '贵州茅台', market: 'CN', qty: 10, cost: 1520 },
      { code: '300750', name: '宁德时代', market: 'CN', qty: 100, cost: 352.8 },
      { code: '00700', name: '腾讯控股', market: 'HK', qty: 200, cost: 520.4 },
      { code: '01810', name: '小米集团-W', market: 'HK', qty: 2000, cost: 38.6 },
      { code: 'NVDA', name: '英伟达', market: 'US', qty: 50, cost: 142.3 },
      { code: 'TSLA', name: '特斯拉', market: 'US', qty: 20, cost: 398.5 },
    ])
  : [];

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
 * 收款通道（银行）
 * ------------------------------------------------------------------ */

export interface DepositChannel {
  id: string;
  label: string;
  bank: string;
  accountName: string;
  /** 账号前缀（原型 `DP_ACC`） */
  accountPrefix: string;
  swift: string;
  /** 到账时间说明 */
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

/** 原型 `const ACC={证券账户:25000,融资账户:0,期权账户:0}` */
export const SUB_ACCOUNT_BALANCE: Record<SubAccount, number> = {
  证券账户: 25000,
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

export const FEE_SEED: FeeSeedRow[] = withMock(MOCK_FEE_SEED, [
  { id: 'demo0', t: '买入', name: '贵州茅台', code: '600519', p: 1450.2, n: 10, day: 3.2 },
  { id: 'demo1', t: '卖出', name: '宁德时代', code: '300750', p: 395.4, n: 100, day: 2.1 },
  { id: 'demo2', t: '买入', name: '腾讯控股', code: '00700', p: 598.5, n: 200, day: 2.6 },
  { id: 'demo3', t: '卖出', name: '小米集团-W', code: '01810', p: 51.8, n: 1000, day: 1.4 },
  { id: 'demo4', t: '买入', name: '英伟达', code: 'NVDA', p: 182.4, n: 50, day: 1.8 },
  { id: 'demo5', t: '卖出', name: '特斯拉', code: 'TSLA', p: 452.1, n: 10, day: 0.7 },
]);

/** 原型 `hms(ts)` —— `HH:mm:ss` */
export function hms(ts: number): string {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/** 原型 `new Date(ts).toLocaleDateString('zh-CN',{month:'2-digit',day:'2-digit'})` → `MM/DD` */
export function mdSlash(ts: number): string {
  const d = new Date(ts);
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

export const ACTIVITIES: ActivityItem[] = withMock(MOCK_ACTIVITIES, [
  {
    id: 'a1',
    title: '新人开户礼',
    desc: '开户即领 30 天港美股免佣卡 + 港股 LV2 行情',
    deadline: '长期有效',
    colors: ['#FF8A3D', '#FF5A3C'],
    joined: false,
  },
  {
    id: 'a2',
    title: '入金送股票',
    desc: '首次入金满 1 万港元，送腾讯控股 1 股',
    deadline: '11-30 截止',
    colors: ['#C08A2A', '#F1D184'],
    joined: false,
  },
  {
    id: 'a3',
    title: '新股打新季',
    /**
     * ⚠️ 金标页 `组件/功能页/67_活动中心.html` 写的是「**申购**港股新股 0 手续费」，
     *    而 `index.html` 的 `ACTS` 写的是「认购港股新股 0 手续费，融资认购低息」。
     *    审计以**金标页**为准（原型 `index.html` 里 `acRender` 被重复定义，
     *    活动版与资产账户版互相覆盖，行为不可靠）。
     */
    desc: '申购港股新股 0 手续费',
    deadline: '10-31 截止',
    colors: ['#2F6BFF', '#36D1FF'],
    joined: false,
  },
  {
    id: 'a4',
    title: '交易大赛',
    desc: '收益排行前 100 名瓜分 10 万奖金池',
    deadline: '11-15 截止',
    colors: ['#6A4BFF', '#C38BFF'],
    joined: false,
  },
]);

/* ------------------------------------------------------------------ *
 * 在线客服：快捷问题与智能回复
 * ------------------------------------------------------------------ */

export const QUICK_QUESTIONS = [
  '如何开户',
  '怎么入金',
  '交易时间',
  '手续费',
  '新股申购',
  '忘记密码',
];

export const FAQ_ENTRIES: { q: string; a: string }[] = withMock(MOCK_FAQ_ENTRIES, [
  { q: '如何开户？', a: '在「开户」页点击立即开户，按指引填写身份信息、上传证件并完成风险测评，最快 3 分钟提交。' },
  { q: '入金需要多久到账？', a: '工作日银行转账通常 1~2 小时到账，非工作日顺延。' },
  { q: '港股交易时间是什么？', a: '上午 9:30-12:00，下午 13:00-16:00，另有开市前竞价及收市竞价时段。' },
  { q: '美股可以盘前盘后交易吗？', a: '支持，盘前 4:00-9:30、盘后 16:00-20:00（美东时间）。' },
  { q: '手续费如何收取？', a: '港股佣金 0.03%（最低 3 港元），美股 0.0049 美元/股（最低 0.99 美元）。' },
  { q: '如何认购新股？', a: '进入「市场 → 新股IPO」，选择可认购新股，输入手数并选择现金或融资认购。' },
  { q: '什么是融资融券？', a: '以账户资产作担保向券商借入资金买入证券（融资）或借入证券卖出（融券），可放大收益也会放大风险。' },
  { q: '忘记登录密码怎么办？', a: '在登录页点击忘记密码，通过手机验证码重置。' },
]);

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
export const CUSTOMER_KB: { key: string; reply: string }[] = withMock(MOCK_CUSTOMER_KB, [
  {
    key: '开户',
    reply:
      '在「开户」页点击立即开户，准备好身份证，按指引填写信息、上传证件并完成风险测评，最快 3 分钟提交。',
  },
  {
    key: '入金',
    reply:
      '可在「我的 → 资金存入」查看收款账户，支持港币、美元、人民币，工作日约 1~2 小时到账。',
  },
  {
    key: '时间',
    reply:
      '港股 9:30-12:00、13:00-16:00；美股 21:30-04:00（夏令时提前 1 小时）；A股 9:30-11:30、13:00-15:00。',
  },
  {
    key: '手续费',
    reply:
      '港股佣金 0.03%（最低 3 港元），美股 0.0049 美元/股（最低 0.99 美元），新开户享 30 天免佣。',
  },
  {
    key: '密码',
    reply: '可在登录页点击「忘记密码」，通过手机验证码重置。',
  },
  {
    key: '新股',
    reply: '进入「市场 → 新股IPO」选择可认购新股，支持现金和融资认购。',
  },
]);

/** 原型 `chatSend` 未命中任何关键词时的兜底文案 */
export const CUSTOMER_FALLBACK = '已记录您的问题，人工客服将在 3 分钟内接入，请稍候～';

/** 智能客服回复（按关键字匹配） */
export function botReply(question: string): string {
  const kw = question.trim();
  if (!kw) return '请输入您的问题，或点击下方快捷问题。';
  const hit = CUSTOMER_KB.find((k) => kw.includes(k.key));
  return hit ? hit.reply : CUSTOMER_FALLBACK;
}

