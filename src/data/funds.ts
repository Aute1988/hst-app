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
  /** 后端算好的当日盈亏（`todayProfit`，旧版叫 `dayProfit`） */
  dayProfit?: number;
  /** 后端算好的当日盈亏比例（`todayProfitPct`，旧版叫 `dayProfitPct`） */
  dayProfitPct?: number;
  /** 后端昨收（`prevPrice`，旧版叫 `prevClose`） */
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
 * ⭐⭐ **2026-11-18** —— **后端持仓汇总**（`GET /fund/positions` 的 `summary`）。
 *
 * ## 字段口径（用户实测确认）
 *
 * ```json
 * { "marketValue": 468380,  // 持有总市值
 *   "profit": 363720,       // 总盈亏
 *   "profitPct": 347.53,    // 总盈亏率（%）
 *   "lockedQty": 1000,      // 总待解锁的持仓（股）
 *   "unpriced": 0 }         // 没拿到现价的持仓数（不参与上面的合计）
 * ```
 *
 * ## 为什么单独存
 *
 * - `summary` 是**后端算好的权威合计**（跨市场、跨币种）
 *   ⇒ 前端自己 `reduce` 出来的合计可能与之不一致（漏 `unpriced` 的口径差异等）；
 * - `profitPct` / `lockedQty` / `unpriced` 这三个字段前端**根本没有**，
 *   ⇒ 必须落缓存才能显示。
 *
 * ⚠️ `summary` 是**全局**合计（没有币种/市场拆分）
 *    ⇒ 只有在「全部持仓同属一个市场」时才能安全地直接用于单个币种/市场的展示。
 */
export interface HoldingSummary {
  /** 持有总市值 */
  marketValue: number;
  /** 总盈亏 */
  profit: number;
  /** 总盈亏率（%） */
  profitPct: number;
  /** 总待解锁股数 */
  lockedQty: number;
  /** 没拿到现价的持仓数（不参与合计） */
  unpriced: number;
  /**
   * ⭐⭐ **2026-11-18** —— 后端 `summary.todayProfit`（**总当日盈亏**）。
   *
   * 后端实测：`{ "todayProfit": -760, "todayProfitCNY": -760 }`
   *
   * ⚠️ 旧版后端字段名是 `dayProfit` ⇒ 两个都兼容读。
   */
  todayProfit: number;
  /**
   * ⭐⭐ **2026-11-18** —— 后端 `summary.byCcy`（**分币种合计**）。
   *
   * 后端实测：
   * ```json
   * [{ "currency": "CNY", "count": 1, "marketValue": 15490,
   *    "profit": 1490, "todayProfit": -760, "todayProfitCNY": -760 }]
   * ```
   *
   * ⇒ 资产页切换币种时，「当日盈亏」直接取**对应币种**的权威值。
   */
  byCcy: {
    currency: string;
    count: number;
    marketValue?: number;
    profit?: number;
    profitPct?: number;
    todayProfit?: number;
    todayProfitCNY?: number;
  }[];
}

/** 后端持仓汇总（运行时由 `applyRemotePositions()` 原地覆盖） */
export const HOLDING_SUMMARY: HoldingSummary = {
  marketValue: 0,
  profit: 0,
  profitPct: 0,
  lockedQty: 0,
  unpriced: 0,
  todayProfit: 0,
  byCcy: [],
};

/* ------------------------------------------------------------------ *
 * ⭐⭐ **2026-11-19** —— 账户总盈亏（`GET /fund/wallet` 的 `data.pnl`）
 * ------------------------------------------------------------------ */

/**
 * ⭐⭐ **2026-11-19** —— **账户总盈亏**（后端 `GET /fund/wallet` 的 `data.pnl`）。
 *
 * ## 为什么要有这一层
 *
 * 之前资产卡片「总盈亏」用的是 `positions.summary.profit`
 * ⇒ 那只是**持仓浮动盈亏**（floating），**不含卖出已兑现的部分**。
 *
 * 后端实测（账号 `3588415149@qq.com`）：
 * ```json
 * "pnl": { "floating": 1490, "realized": 358267.91, "total": 359757.91,
 *          "totalCNY": 359757.91,
 *          "floatByCcy": { "CNY": 1490 },
 *          "realizedByCcy": { "CNY": { "gross":358620, "sellFee":352.09,
 *                                      "net":358267.91, "symbols":2 } } }
 * ```
 * ⇒ `1490 + 358267.91 = 359757.91` ⇒ **总盈亏 = 浮动 + 已实现**。
 *
 * ⇒ 资产卡片「总盈亏」应显示 `pnl.total`（CNY 口径），
 *   港股 / 美股切换时按 `floatByCcy` / `realizedByCcy` 取对应币种。
 */
export interface WalletPnl {
  /** 浮动盈亏（持仓未卖出部分） */
  floating: number;
  /** 已实现盈亏（卖出兑现部分，已扣手续费） */
  realized: number;
  /** 总盈亏 = 浮动 + 已实现 */
  total: number;
  /** 浮动盈亏（CNY 折算） */
  floatingCNY: number;
  /** 已实现盈亏（CNY 折算） */
  realizedCNY: number;
  /** 总盈亏（CNY 折算） */
  totalCNY: number;
  /** 分币种浮动盈亏：`{ CNY: 1490 }` */
  floatByCcy: Record<string, number>;
  /** 分币种已实现盈亏（**已扣费**的净额） */
  realizedByCcy: Record<string, number>;
  /** 分币种已实现盈亏（未扣费总额） */
  grossByCcy: Record<string, number>;
  /** 后端说数据是否可信 */
  trusted: boolean;
  /** ⭐ 后端**确实给了** `pnl` 字段（没给 ⇒ false） */
  hasData: boolean;
}

/**
 * ⭐⭐ **2026-11-19** —— 后端账户总盈亏（运行时由 `applyRemoteWallet()` 原地覆盖）。
 *
 * ⚠️ `total = 0` **不代表**「没有盈亏」—— 后端没给 `pnl` 时保持全 0。
 */
export const WALLET_PNL: WalletPnl = {
  floating: 0,
  realized: 0,
  total: 0,
  floatingCNY: 0,
  realizedCNY: 0,
  totalCNY: 0,
  floatByCcy: {},
  realizedByCcy: {},
  grossByCcy: {},
  trusted: false,
  hasData: false,
};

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
 * ⭐⭐⭐ **2026-11-26** —— 各币种的**可取资金**（后端 `wallets[].withdrawable`）。
 *
 * ## 后端口径（用户 2026-11-26 定义，实测已生效）
 *
 * ```json
 * { "currency": "CNY",
 *   "total": 127163.68,        // = 在途 + 可取 + 冻结
 *   "available": 127163.68,    // = 余额 + 在途  ← 可用于「买入」
 *   "withdrawable": 126043.29,// = 余额           ← 可用于「提现」
 *   "frozen": 0,              // 挂单冻结
 *   "pendingSettle": 1120.39 }// T+1 在途（已卖出未交收）
 * ```
 *
 * ⇒ **后端已直接给出 `withdrawable`**，前端**不要**再自己算
 *   （`available − frozen` 是**旧口径**，会漏掉在途 ⇒ 数字偏大）。
 *
 * ⚠️ 实测关系（第二套 `api.hoor8.cn` CNY）：
 *   `127163.68 == 1120.39(在途) + 126043.29(可取) + 0(冻结)` ✅
 */
export const WALLET_WITHDRAWABLE: Record<Currency, number> = { CNY: 0, HKD: 0, USD: 0 };

/**
 * ⭐⭐ **2026-11-26 修正** —— 取某币种的**可取金额**。
 *
 * ## 口径变更（后端已给权威值）
 *
 * ⚠️ **旧口径**：`available − frozen`
 *   ⇒ `available` 现在**已含在途**（后端 2026-11-26 起改的），
 *      所以 `available − frozen` **仍然含在途** ⇒ **偏大**，会多算在途那部分。
 *
 * ✅ **新口径**：直接用后端 `wallets[].withdrawable`（= 余额，已扣冻结与在途）。
 *
 * 后端口径（实测 `api.hoor8.cn` CNY）：
 * ```
 * total       = 在途 + 可取 + 冻结 = 1120.39 + 126043.29 + 0
 * available   = 余额 + 在途        = 127163.68   ← 买入用
 * withdrawable= 余额               = 126043.29   ← 提现用
 * ```
 *
 * ⇒ **提现只能提「余额」**，在途要等交收（A股 T+1 / 港股 T+2 / 美股 T+1）。
 *
 * ⚠️ 后端没给 `withdrawable`（旧版本）时，回退到 `available − frozen`。
 *
 * @param c 币种
 * @returns 可取金额
 */
export function walletWithdrawable(c: 'CNY' | 'HKD' | 'USD' | 'USDT'): number {
  if (c === 'USDT') return Math.max(0, walletAvailable('USDT'));
  const backend = WALLET_WITHDRAWABLE[c];
  /** 后端给了权威值 ⇒ 直接用 */
  if (Number.isFinite(backend) && backend > 0) return backend;
  /** 回退（旧后端没有 `withdrawable` 字段） */
  return Math.max(0, walletAvailable(c) - (WALLET_FROZEN[c] ?? 0));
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
 * ⭐⭐⭐ **2026-11-26 修正** —— 取某币种的**「可买资金」**。
 *
 * ## ⚠️ 后端已改口径 ⇒ **不再需要前端再加在途**
 *
 * ### 2026-11-25（旧）：前端自己加
 * ```
 * 可买 = available + pendingSettle
 * ```
 * 当时后端 `available` **不含**在途 ⇒ 前端必须自己补。
 *
 * ### 2026-11-26（现在）：后端已含
 * 后端 `GET /fund/wallet` 的 `available` **已经含在途**（实测 `api.hoor8.cn` CNY：
 * `available = 127163.68 = 余额 126043.29 + 在途 1120.39`）
 * ⇒ **再加一次 `pendingSettle` 就是重复计算**（实测会多算 1120.39）。
 *
 * ## 真实交收制度（用户 2026-11-25 确认）
 *
 * | | 股票交收（持仓 T+N） | 资金交收（**提现** T+N） | **卖出资金买入** |
 * |---|---|---|---|
 * | A股 | T+1 | T+1 | ✅ **当天可用** |
 * | 港股 | T+0 | T+2 | ✅ **当天可用** |
 * | 美股 | T+0 | T+1 | ✅ **当天可用** |
 *
 * ⇒ `fundDays` 约束的是**提现**，**不是买入**。
 *
 * ## 两个口径（后端权威）
 *
 * - **可买资金** = `available`（**已含在途**）—— 买入用
 * - **可取资金** = `withdrawable`（余额，不含在途）—— 提现用
 *
 * @param c 币种
 * @param available 该币种的可用资金（`WALLET[c]`，**已含在途**）
 */
export function walletBuyable(c: 'CNY' | 'HKD' | 'USD' | 'USDT', available: number): number {
  return Math.max(0, available);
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

/**
 * ⭐⭐ **2026-11-18** —— **已删除前端写死的 USDT 提现手续费 / 最低提现**
 *    （`USDT_WITHDRAW_FEE` = `{TRC20:1, ERC20:5}` / `USDT_WITHDRAW_MIN` = `10`）。
 *
 * ## 为什么删
 *
 * 真实手续费由**后端下单时计算并返回**（`POST /fund/withdrawals` 响应里的 `fee`），
 * 后端可随时调整（改费率 / 活动减免）。
 *
 * ⇒ 前端写死 ⇒ 页面显示的数字与**实际扣费不一致**
 *    ⇒ 提现是**资金操作**，少收多收都是事故。
 *
 * ⚠️ 后端**目前没有**独立的「USDT 提现配置」接口
 *    （接口文档里 `TRC20=1 / ERC20=5` 只是**校验规则说明**，
 *      `GET /fund/usdt-deposit-config` 是**充值**配置）
 *    ⇒ 提交前拿不到权威手续费 ⇒ 页面不显示具体数字，
 *      提交后用后端返回的 `fee` 写入提现单（记录页显示真实值）。
 *
 * ⇒ 后端补上提现配置接口后，这里可以再接回来。
 */

/* ------------------------------------------------------------------ *
 * 汇率（货币兑换，1 单位 from = rate 单位 to）
 * ------------------------------------------------------------------ */

/**
 * 汇率（货币兑换，1 单位 from = rate 单位 to）
 *
 * ⭐⭐ **2026-11-18** —— **不再无声地用写死汇率算资产**。
 *
 * ## 原来的问题
 *
 * `FXR` 写死 `{HKD:1, USD:7.78, CNY:1.08, USDT:7.77}`，
 * 后端 `GET /fund/fx-rates` 到位时会被覆盖，但**接口失败时**：
 * - `walletTotal()` 用假汇率算出**假的总资产**（用户看到「我的资产 ¥X」）；
 * - `holdingRate()` 算出**假的持仓市值**；
 * - `ConvertScreen` 的兑换预览用假汇率 ⇒ 用户看到的兑换比例是**错的**
 *   ⇒ 用户按这个比例下单 ⇒ **兑换金额对不上**。
 *
 * ## 现在的做法
 *
 * 保留一份**参考汇率**（仅用于「后端完全拿不到汇率」时避免除零 / 显示 NaN），
 * 但用 `hasRemoteRates` 标记**是否来自后端**：
 * - 来自后端 ⇒ 一切照常；
 * - **不是**后端 ⇒ 页面显示「汇率暂不可用」，**不显示假数字**。
 *
 * ⚠️ 参考汇率取自**原型** `index.html` 的 `FXR`（HKD 基准），
 *    不是随便编的数；但它**只用于占位**，不参与任何对外展示的计算。
 */
export const FXR: Record<'CNY' | 'HKD' | 'USD' | 'USDT', number> = {
  HKD: 1,
  USD: 7.78,
  CNY: 1.08,
  USDT: 7.77,
};

/**
 * ⭐⭐ **2026-11-18** —— **汇率是否来自后端**。
 *
 * ⚠️ `false` ⇒ `FXR` 是**占位值**，任何跨币种换算结果**都不能对外展示**。
 *    由 `applyRemoteRates()`（`src/api/remoteCache.ts`）在拿到
 *    `GET /fund/fx-rates` 后置为 `true`。
 */
export const FX_STATUS = { fromRemote: false };

/**
 * 汇率是否已来自后端。
 *
 * @returns `true` = `FXR` 是后端实时汇率；`false` = 占位值，不可用于展示。
 */
export function hasRemoteRates(): boolean {
  return FX_STATUS.fromRemote;
}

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

/**
 * ⭐⭐ **2026-11-18** —— **已删除前端费率计算**（`calcFees` / `calcCnFees` /
 *    `calcHkFees` / `calcUsFees` / `FEE_CN` / `FEE_HK` / `FEE_US` / `FeeCalcResult`）。
 *
 * ## 为什么删
 *
 * 这些函数按**前端写死的费率**逐项算佣金 / 印花税 / 过户费 / SEC 费…
 *
 * ## 危害
 *
 * 1. **费率会变** —— 后端 `GET /config/fee-rates` 是权威来源（实测已返回真实费率），
 *    前端这份**写死值不会更新** ⇒ 前端算出来的费用与后端实际扣费**对不上**；
 * 2. **本身就是死代码** —— 费用明细页早已改用后端
 *    `GET /fund/fees`（`src/api/trade.ts` 的 `fetchFees`），
 *    这套函数**没有任何调用方**；
 * 3. **误导后续维护** —— 留着会让下一个人以为前端应该用它算费用。
 *
 * ⇒ 删除。费用一律以后端 `GET /fund/fees` + `GET /config/fee-rates` 为准。
 */

/* ------------------------------------------------------------------ *
 * 费率说明脚注（后端 `GET /config/fee-rates` 的 `note`）
 * ------------------------------------------------------------------ *

/**
 * 费用说明脚注（**后端不可用时的降级值**）
 *
 * ⚠️ **2026-11-18 上线前清理** —— 原文是「**收费标准（演示）**：A股 佣金 0.025%…」
 *    （照搬原型 `index.html` L2098 的 `.fnote`）。
 *    ⇒ 线上版**不能带「（演示）」** ⇒ 改成正式口径「收费标准：…」。
 *
 * ⚠️ **本值只是「后端不可用」的降级值** —— `FeeDetailScreen`
 *    优先用 `GET /config/fee-rates` 的 `note`（实测与后端逐字一致）。
 */
export const FEE_RATE_NOTE =
  '收费标准：A股 佣金 0.025%（最低 5 元）、印花税 0.05%（仅卖出）、过户费 0.001%；' +
  '港股 佣金 0.03%（最低 3 港元）、平台费 15 港元/笔、印花税 0.1%、交易费、证监会征费、结算费；' +
  '美股 佣金 0.0049 美元/股（最低 0.99）、平台费 0.005 美元/股、交收费，卖出另收 SEC 费与 TAF';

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

