/**
 * 后端接口的数据类型
 *
 * ⚠️ **字段名以实际后端返回为准**（已用 `scripts/_dump-api.mjs` 逐个核对），
 * 与 `docs/后端接口需求文档.md` 有出入的地方在这里**按实际实现**，
 * 并在注释里标注差异。
 */

/* ================================================================== *
 * 1. 认证与用户
 * ================================================================== */

export interface UserProfile {
  logged: boolean;
  userId: string;
  email: string;
  phone: string;
  org: string;
  nickname: string;
  /** 头像索引 0~5 */
  avatar: number;
  /**
   * ⚠️ **自定义图片头像 URL**（2026-11-14）
   *
   * ⚠️ 后端 `GET /user/profile` **当前不下发**此字段（只返回 `avatar` 索引），
   *   ⇒ 前端图片头像暂走**本地持久化**（`useAppStore.user.avatarUrl`）。
   *
   * 后端支持后（见缺陷清单 B-31），此字段可直接使用。
   */
  avatarUrl?: string;
  hasPassword: boolean;
  hasFundPassword: boolean;
  createdAt: number;
}

export interface SendCodeResult {
  sendId: string;
  /** 验证码有效期（秒） */
  expiresIn: number;
  /** 重发冷却（秒） */
  resendAfter: number;
  /**
   * ⚠️ 后端测试环境**直接返回验证码**（正式环境应移除）。
   *
   * ⚠️ **类型是 `number`（不是 string）** —— 后端 JSON 实际返回
   *   `"testCode":256739`（无引号）。
   *   之前误写成 `string` ⇒ `setCode(testCode)` 把数字塞进 state
   *   ⇒ 提交时 `code.trim()` 抛 `TypeError`
   *   ⇒ 表单报「网络异常，请稍后重试」，且请求根本没发出。
   */
  testCode?: number | string;
}

export interface LoginResult {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: UserProfile;
}

/* ------------------------------------------------------------------ *
 * 1.0 / 1.0bis 测试机构码（`GET /auth/org-code/pick`）
 * ------------------------------------------------------------------ */

/** 单条机构码 */
export interface ApiOrgCode {
  id: number;
  code: string;
  batch_no: string;
  /** 0 = 未使用 */
  status: number;
  create_time: number;
}

/** 领取 / 预览机构码的返回 */
export interface ApiOrgCodePick {
  /** 机构码（首个） */
  org: string;
  list: ApiOrgCode[];
  /** 下一页游标 */
  nextAfterId: number;
  /** 剩余可用总数 */
  unusedTotal: number;
}

/** 1.6bis 重置登录密码（`POST /auth/reset-password`） */
export interface ApiResetPasswordResult {
  /** 重置时间戳 */
  resetAt: number;
}

/* ================================================================== *
 * 2. 开户与账户
 * ================================================================== */

/** 开户市场 —— ⚠️ 后端仍有 `comprehensive`（文档 v2.1 已删除） */
export type AccountType = 'cn' | 'hk' | 'us' | 'comprehensive';

/** 交易权限状态 */
export type TradePermStatus = 'none' | 'applying' | 'on';

export interface BankCard {
  id: string;
  holder: string;
  bank: string;
  branch: string;
  cardNo: string;
  isDefault: boolean;
}

export interface UsdtAddress {
  id: string;
  net: 'TRC20' | 'ERC20';
  addr: string;
  remark: string;
  isDefault: boolean;
}

export interface AccountStatus {
  opened: boolean;
  /** 当前步骤 0~3 */
  openStep: number;
  accountType: AccountType | null;
  accountNo: string;
  realName: string;
  idCard: string;
  idFront: boolean;
  idBack: boolean;
  bankName: string;
  bankBranch: string;
  bankCard: string;
  hasFundPassword: boolean;
  cards: BankCard[];
  usdtAddrs: UsdtAddress[];
  /** ⚠️ 后端已实现 */
  tradePerms: Record<'CN' | 'HK' | 'US', TradePermStatus>;
  /* ------------------------------------------------------------------ *
   * ⚠️ **2026-11-14 全接口实测新增字段**（前端原类型全缺）
   * ------------------------------------------------------------------ */
  /**
   * ⚠️ **是否已提交实名认证**（实测 `GET /account/status` 返回）。
   *
   * ⚠️ **后端 `openStep` 不会因为提交实名而推进** ——
   *   实测：提交实名后 `identitySubmitted: true` / `auditStatus: "pending"`，
   *   但 `openStep` **仍是 0**。
   *   ⇒ 前端若直接用 `st.openStep` 覆盖本地进度，
   *     App 重启后用户会被**打回第 0 步（重新实名）**，
   *     而后端此时会返 `40302 实名认证资料审核中，请勿重复提交` ⇒ **死循环**。
   *
   * ⇒ 前端必须用 `identitySubmitted` / `cards` / `opened` **自行推导**步骤。
   */
  identitySubmitted?: boolean;
  /** ⚠️ 审核状态：`none` / `pending` / `approved` / `rejected`（实测值） */
  auditStatus?: 'none' | 'pending' | 'approved' | 'rejected' | (string & {});
  /** ⚠️ 审核状态码（`-1` = 未提交 / `0` = 待审） */
  auditStatusCode?: number;
  /** ⚠️ 审核备注 / 驳回原因 */
  auditRemark?: string;
  /** ⚠️ 审核时间戳（实测未审核时为 `0`） */
  auditTime?: number;
}

export interface IdentityResult {
  openStep: number;
  identityId: string;
}

export interface BankCardResult {
  openStep: number;
  card: BankCard;
}

export interface RiskResult {
  opened: boolean;
  openStep: number;
  accountType?: AccountType;
  accountNo: string;
  hasFundPassword: boolean;
  level?: string;
  tradePerms?: Record<'CN' | 'HK' | 'US', TradePermStatus>;
}

/* ================================================================== *
 * 2bis. 交易权限
 * ================================================================== */

export interface TradePermItem {
  market: 'CN' | 'HK' | 'US';
  name: string;
  status: TradePermStatus;
  /** 门槛（累计净入金 · 人民币） */
  need: number;
  netDeposit: number;
  /** 进度 0~1 */
  progress: number;
  remaining: number;
  canApply: boolean;
  isOpenMkt: boolean;
  createdAt: number | null;
}

export interface TradePermList {
  openMkt: 'cn' | 'hk' | 'us' | null;
  list: TradePermItem[];
  summary: {
    netDeposit: number;
    maxNeed: number;
    appliedCount: number;
  };
}

export interface TradePermThreshold {
  market: 'CN' | 'HK' | 'US';
  name: string;
  openMkt: 'cn' | 'hk' | 'us' | null;
  need: number;
  netDeposit: number;
  canApply: boolean;
  isOpenMkt: boolean;
  rule: string;
}

export interface TradePermApplyResult {
  market: 'CN' | 'HK' | 'US';
  status: TradePermStatus;
  applyId?: string;
  createdAt?: number;
  expectFinishAt?: number;
}

/* ================================================================== *
 * 3. 行情
 * ================================================================== */

/** 后端行情快照（代码**带前缀**，见 `codeAdapter`） */
export interface ApiQuote {
  code: string;
  name: string;
  mkt: 'CN' | 'HK' | 'US';
  /** 后端返回 `SSE`/`SZSE`/`HKEX`/`NYSE` */
  exch: string;
  p: number;
  prev: number;
  /**
   * ⚠️ **后端 `change`**（2026-11-14 全接口实测复核）
   *
   * ## 实测口径：**CN/HK = 涨跌幅 %；US 不可用**
   *
   * | 取证 | 结论 |
   * |---|---|
   * | `/market/indices` 同条目另有 `change_price`（涨跌额）：`IXIC change=-0.91, change_price=-229.82`，`-229.82/25136.27*100 = -0.9143%` | `change` = **%** |
   * | 板块成分股 `change` 与 `/market/rank.change` **逐条一致**（39/39） | 那两者 = **%** |
   * | A股 `change` 按 **%** 反推昨收 → **16/16** 落在 `[low, high]` 区间内 | A股 = **%** |
   * | 美股 `change` 与真实值**完全对不上**（`gb_nvda -4.86` vs 真 `+0.082%`） | **US 忽略** |
   *
   * ⚠️ **为什么必须有这个字段**：
   *   后端 `prev`（昨收）字段**坏了** —— CN/HK 100% `p == prev`，
   *   ⇒ 前端若用 `p - prev` 自算涨跌，A股/港股会**恒为 0**（显示灰色）。
   *
   * ⇒ ⚠️ **绝不要直接当涨跌额用**（旧代码踩过坑）。
   *   统一走 `src/utils/format.ts` 的 `calcChange()`。
   */
  change?: number;
  d: number;
  idx: boolean;
  live: boolean;
  open: number;
  high: number;
  low: number;
  volume: number;
  amount: number;
  /**
   * ⚠️ **2026-11-14 实测新增** —— 均价。
   * ```
   * 600519 avg = 1425.29   （与 `p` / `open` 同量级，合理）
   * gb_aapl avg = 0        （美股后端未填）
   * ```
   */
  avg?: number;
  marketCap: number;
  /**
   * ⭐⭐ **2026-11-28 自建腾讯源新增** —— 换手率 %。
   *
   * ⚠️ **字段名坑**：后端原字段叫 `turnover_rate`，前端读 `turnover`
   * ⇒ **对不上 ⇒ 详情页「换手率」永远 `--`**。
   * ⇒ 现在后端**两个都返回**（`turnover` 为主）。
   */
  turnover?: number;
  /** ⚠️ 旧字段名（向后兼容） */
  turnover_rate?: number;
  /**
   * ⭐⭐ **2026-11-28 自建腾讯源新增** —— 股本 / 流通股本。
   *
   * 实测 `sh600519`：`totalShares = 1250081601` / `floatShares = 1250081601`
   * ⇒ **市值 = totalShares × 现价**（已与腾讯字段 44/45 交叉验证，完全一致）。
   */
  totalShares?: number;
  floatShares?: number;
  /** 流通市值（腾讯字段 44，单位「元」） */
  floatMarketCap?: number;
  /**
   * ⭐⭐ **2026-11-14 后端新增** —— 主动买入 / 主动卖出 / 主动净额。
   *
   * 实测样本（美股 AAPL）：
   * ```json
   * { "activeBuy": 15015044, "activeSell": 25012423, "activeNet": -9997379 }
   * ```
   * ⚠️ **老版本后端没有这三个字段** ⇒ 全部可选，缺失时前端显示 `--`。
   *
   * ⭐⭐ **2026-11-28 自建腾讯源接入** —— tickflow **没有**主动买卖数据
   *   ⇒ 改用腾讯的**外盘（主动买入）/ 内盘（主动卖出）**（A 股，单位「股」）。
   *   港股 / 美股腾讯**不提供**外盘内盘 ⇒ 这两个市场仍为 0。
   */
  activeBuy?: number;
  activeSell?: number;
  activeNet?: number;
  /** 格式化市值文本 */
  mktCap: string;
  pe: number;
  sector: string;
  weight: number;
  /**
   * ⭐⭐ **2026-11-28** —— **数据时刻**（Unix **秒**）。
   *
   * 后端 `/market/quotes` 每条都带 `t` ⇒ 休市日用它算「快照截止日」。
   */
  t?: number;
}

export interface ApiIndex {
  code: string;
  name: string;
  mkt: 'CN' | 'HK' | 'US';
  p: number;
  prev: number;
  d: number;
  /**
   * ⚠️ **涨跌幅 %**（2026-11-14 实测）。
   *
   * 取证：`/market/indices` 同条目另有 `change_price`（涨跌额）：
   * ```
   * IXIC  change = -0.91   change_price = -229.82
   *        -229.82 / 25136.27 * 100 = -0.9143%   ← change 是 %
   * ```
   */
  change?: number;
  /** ⚠️ **涨跌额**（仅美股指数后端填了；A/港股恒为 0） */
  change_price?: number;
  /**
   * ⭐⭐ **2026-11-28** —— **数据时刻**（Unix **秒**）。
   *
   * ⇒ 休市日用它算「快照截止日」（见 `src/utils/marketHoliday.ts`）。
   */
  t?: number;
}

export interface ApiConstituent {
  name: string;
  code: string;
  p: number;
  /** 涨跌幅 % */
  c?: number;
  /**
   * 权重 %。
   *
   * ⚠️ **可选**：后端对**美股指数**（`gb_$ixic` / `gb_$inx`）的成分股接口
   * 返回的其实是「指数行情列表」（`{code,name,mkt,p,prev,d}`）—— 没有 `c` / `w`。
   * ⇒ 类型上必须允许缺失，运行时由 `api/market.ts` 兜底。
   */
  w?: number;
  /** 后端「指数行情」形态才会带的字段 */
  mkt?: string;
  prev?: number;
  d?: number;
}

export interface ApiKline {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

export interface ApiKlineResult {
  period: string;
  prevClose: number;
  list: ApiKline[];
}

export interface ApiOrderBook {
  level: number;
  price: number;
  volume: number;
}

export interface ApiOrderBookResult {
  bids: ApiOrderBook[];
  asks: ApiOrderBook[];
}

export interface ApiSearchItem {
  code: string;
  name: string;
  mkt: 'CN' | 'HK' | 'US';
  p: number;
  prev: number;
  d: number;
}

/**
 * ⚠️ **2026-11-16 后端结构已变更** —— `items[]` 不再只有 `label` / `count`。
 *
 * ## 实测样本（`GET /market/distribution?market=CN`）
 *
 * ```json
 * {
 *   "market": "CN",
 *   "sampled": 5892,
 *   "limitUpDown": true,
 *   "items": [
 *     { "key": "limit_up", "label": "涨停",   "min": 9.9,  "max": null, "count": 43 },
 *     { "key": "up_7",     "label": ">=7",    "min": 7,    "max": 9.9,  "count": 30 },
 *     { "key": "up_5_7",   "label": "5~7",    "min": 5,    "max": 7,    "count": 33 },
 *     { "key": "up_3_5",   "label": "3~5",    "min": 3,    "max": 5,    "count": 84 },
 *     { "key": "up_0_3",   "label": "0~3",    "min": 0,    "max": 3,    "count": 584 },
 *     { "key": "flat",     "label": "平盘",   "min": 0,    "max": 0,    "count": 720 },
 *     { "key": "dn_0_3",   "label": "-3~0",   "min": -3,   "max": 0,    "count": 2896 },
 *     { "key": "dn_3_5",   "label": "-5~-3",  "min": -5,   "max": -3,   "count": 929 },
 *     { "key": "dn_5_7",   "label": "-7~-5",  "min": -7,   "max": -5,   "count": 340 },
 *     { "key": "dn_7",     "label": "<=-7",   "min": -9.9, "max": -7,   "count": 159 },
 *     { "key": "limit_dn", "label": "跌停",   "min": null, "max": -9.9, "count": 74 }
 *   ]
 * }
 * ```
 *
 * ## 新增字段
 *
 * | 字段 | 含义 |
 * |---|---|
 * | `key` | 区间**稳定标识**（`limit_up` / `up_7` / `flat` / `dn_3_5` …）⇒ 用作 React `key` 最稳（`label` 是文案，会改） |
 * | `min` / `max` | 区间涨跌幅上下界（**%**）；`null` 表示该端开放（如 `limit_up` 的 `max = null`） |
 * | `sampled` | 统计样本数 |
 * | `limitUpDown` | 是否包含涨跌停档 |
 *
 * ⚠️ **`min` / `max` 是「区间」而不是「涨跌幅值」** —— 例如 `up_5_7` 的
 *    `min=5, max=7` 表示「涨 5% ~ 7%」这一档，**不是**该股的涨跌幅。
 */
export interface ApiDistribution {
  market: string;
  items: ApiDistributionItem[];
  /** 统计样本数 */
  sampled?: number;
  /** 是否包含涨跌停档 */
  limitUpDown?: boolean;
}

export interface ApiDistributionItem {
  /** 区间稳定标识（`limit_up` / `up_7` / `flat` / `dn_3_5` …） */
  key?: string;
  /** 展示文案（`涨停` / `>=7` / `5~7` / `平盘` / `-3~0` …） */
  label: string;
  /** 区间下界（涨跌幅 %）；`null` = 开放 */
  min?: number | null;
  /** 区间上界（涨跌幅 %）；`null` = 开放 */
  max?: number | null;
  /** 该档的标的数量 */
  count: number;
}

/**
 * ⚠️ **2026-11-14 全接口实测** —— 板块 `change` 的口径。
 *
 * 实测（`GET /market/sectors`）：
 * ```
 * {"name":"半导体","change":0.02,"leader":"英伟达"}
 * {"name":"医药","change":-0.01,"leader":"恒瑞医药"}
 * ```
 * 板块 `change` 与其成分股 `change` **同单位（涨跌幅 %）**：
 * 半导体 `change=0.02`，成分股均值 = 0.0233 ★一致。
 *
 * ⚠️ **旧实现把它当小数**（`Math.abs(change) <= 1` 时 `* 100`）
 *   ⇒ `0.02%` 被放大成 `2.00%`（**100 倍误差**）⇒ 已修正为直接使用。
 *
 * ⚠️ **后端不返回 `leaderChange`**（领涨股涨跌幅）⇒
 *   前端需自己从行情表里查领涨股代码算（见 `MarketScreen.tsx`）。
 */
export interface ApiSector {
  name: string;
  /** ⚠️ **涨跌幅 %**（不是小数！） */
  change: number;
  /** 领涨股**名称**（无涨跌幅字段） */
  leader: string;
}

/**
 * 板块详情（`GET /market/sectors/{name}/detail`）。
 *
 * ⚠️ **2026-11-14 实测** —— `stocks[].change` 是**涨跌幅 %**
 * （`gb_nvda` = `0.08`，与 `/market/rank` 完全一致），
 * **不是**涨跌额。
 */
export interface ApiSectorDetail {
  name: string;
  /** ⚠️ **涨跌幅 %** */
  change: number;
  leader: string;
  up: number;
  down: number;
  /**
   * ⭐⭐ **2026-11-28** —— **主力净流入**。
   *
   * ⚠️ **口径变了**：
   * - **旧后端**：裸 float（`3556.204186`）⇒ 页面显示成 `3556.204186`（**没有单位**）
   * - **新后端**：带单位的字符串（`+35.6亿`）
   *
   * ⇒ 前端**两种都兼容**（见 `SectorScreen.tsx` 的 `inflow` 格式化）。
   */
  inflow: string | number;
  /** ⚠️ `change` 是**涨跌幅 %** */
  stocks: { code: string; name: string; price: number; change: number }[];
}

export interface ApiRankItem {
  code: string;
  name: string;
  p: number;
  prev: number;
  /** 涨跌幅 % */
  change: number;
  /** 成交额（亿） */
  amount: number;
  /** 换手率 % */
  turnover: number;
}

export interface ApiFundFlow {
  name: string;
  cur: string;
  net: number;
  inflow: number;
  outflow: number;
  extra: { label: string; value: number }[];
  distribution: { label: string; value: number }[];
  sectors: { name: string; value: number }[];
  /**
   * ⭐ **2026-11-14 后端新增** —— 周期 / 天数 / 近 N 日趋势序列。
   *
   * 实测样本（港股）：
   * ```json
   * "period": "5d", "days": 5,
   * "trend": [
   *   { "date": "2026-11-09", "net": -1.8304 },
   *   { "date": "2026-11-13", "net": 11.8514 }
   * ]
   * ```
   * ⚠️ **老版本后端没有** ⇒ 可选。
   */
  period?: string;
  days?: number;
  trend?: { date: string; net: number }[];
  /**
   * ⭐ **2026-11-14 后端新增** —— 实时资金流统计。
   *
   * 实测样本（港股）：`"real": true, "turnover": 0.39,
   * "activeBuy": 210341619, "activeSell": 181690477,
   * "activeNet": 28651142, "trackCount": 11`
   */
  real?: boolean;
  /** 换手率 % */
  turnover?: number;
  /** 主动买入 */
  activeBuy?: number;
  /** 主动卖出 */
  activeSell?: number;
  /** 主动净额 */
  activeNet?: number;
  /** 跟踪标的数 */
  trackCount?: number;
}

export interface ApiFundFlowRank {
  code: string;
  name: string;
  main: number;
}

/**
 * ⭐⭐⭐ **个股资金流向**（2026-11-28 用户需求：「主力流入，散户流入，
 *            主力流出，散户流出」）。
 *
 * 后端 `GET /market/fund-flow/stock?code=xxx&days=N`。
 *
 * ⚠️ **金额单位统一是「亿」**（与 `cur` 一致）。
 */
export interface ApiStockFundFlow {
  /** 后端代码（`sh600519`） */
  code: string;
  /** 单位（`亿元`） */
  cur: string;
  /** 数据日期（`YYYY-MM-DD`）—— 周末回退到最近交易日 */
  date: string;
  /** 主力流入（超大单 + 大单） */
  mainIn: number;
  /** 主力流出 */
  mainOut: number;
  /** 散户流入（中单 + 小单） */
  retailIn: number;
  /** 散户流出 */
  retailOut: number;
  /** 总流入 */
  inflow: number;
  /** 总流出 */
  outflow: number;
  /** 净额 */
  net: number;
  /** 4 档明细（`in` / `out` / `value`=净额，单位亿） */
  distribution: { label: string; in: number; out: number; value: number }[];
  /** 近 N 日主力净额（亿） */
  trend: { date: string; net: number }[];
  /** 采样根数（0 ⇒ 无数据） */
  barsUsed: number;
}

export interface ApiBlockTrade {
  code: string;
  name: string;
  buyer: string;
  price: number;
  premium: number;
  amount: number;
  time: number;
}

export interface ApiPrePost {
  session: string;
  list: {
    code: string;
    name: string;
    prePrice: number;
    prePct: number;
    closePrice: number;
  }[];
}

export interface ApiWarrant {
  name: string;
  code: string;
  price: number;
  changePct: number;
  leverage: string;
  strike: number;
  strikeLabel: string;
  expiry: string;
}

export interface ApiAdr {
  rate: number;
  list: { code: string; name: string; hkPrice: number; adrPrice: number; premium: number }[];
}

export interface ApiOtc {
  code: string;
  name: string;
  price: number;
  changePct: number;
}

export interface ApiOption {
  name: string;
  call: boolean;
  price: number;
  changePct: number;
  volume: number;
  /** ⚠️ **2026-11-12 实测后端返回**（原类型里漏了） */
  openInterest: number;
  iv: number;
}

export interface ApiCcass {
  summary: {
    holding: number;
    concentration: number;
    change5d: number;
    participants: number;
  };
  list: { name: string; percent: number; change: number }[];
}

/* ================================================================== *
 * 4. 交易
 * ================================================================== */

/** ⚠️ 后端已按文档建议改名为 `allowLimit` / `allowMarketOrder` */
export interface ApiTradeRule {
  market: 'CN' | 'HK' | 'US';
  allowLimit: boolean;
  allowMarketOrder: boolean;
  ipo: boolean;
  margin: boolean;
}

export type OrderStatus = 'reviewing' | 'pending' | 'filled' | 'cancelled';

export interface ApiOrder {
  id: string;
  code: string;
  name: string;
  market: 'CN' | 'HK' | 'US';
  side: 'buy' | 'sell';
  type: 'limit' | 'market';
  price: number;
  qty: number;
  amount: number;
  status: OrderStatus;
  createdAt: number;
}

export interface ApiOrderCalc {
  availableCash: number;
  availableQty: number;
  maxBuyQty: number;
  maxSellQty: number;
  lotSize: number;
  referencePrice: number;
  maxAmount: number;
  /**
   * ⚠️ **2026-11-14 实测新增** —— 预估手续费。
   * ```json
   * { "availableCash":0, ..., "maxAmount":0, "estimatedFee":0, "feeItems":[] }
   * ```
   */
  estimatedFee?: number;
  /** ⚠️ **2026-11-14 实测新增** —— 分项费用明细 */
  feeItems?: {
    name: string;
    amount: number;
    rate?: number;
    note?: string;
    [k: string]: unknown;
  }[];
}

/* ================================================================== *
 * 5. 资金
 * ================================================================== */

export interface ApiWallet {
  userId: number;
  /** ⚠️ 后端字段是 `wallets`（文档写 `balances`） */
  wallets: {
    currency: 'CNY' | 'HKD' | 'USD' | 'USDT';
    total: number;
    available: number;
    frozen: number;
    /**
     * ⭐⭐⭐ **2026-11-26** —— 后端**权威可取资金**（= 余额，**不含在途**）。
     *
     * 后端口径（用户 2026-11-26 定义，实测 `api.hoor8.cn` CNY）：
     * ```
     * total        = 在途 + 可取 + 冻结
     * available    = 余额 + 在途      ← 买入用
     * withdrawable = 余额             ← 提现用
     * ```
     */
    withdrawable?: number;
    /**
     * ⭐ **v2.8** —— T+1 在途资金：已卖出但**尚未交收**。
     *   ⚠️ 已计入 `available`（可买），但**不含**在 `withdrawable`（可取）。
     */
    pendingSettle?: number;
    /** ⭐ **v2.8** —— 在途资金的交收时间（毫秒时间戳，`null` = 无在途） */
    settleAt?: number | null;
    /** ⭐ **v2.8** —— 在途笔数 */
    settleCount?: number;
  }[];
  /** ⚠️ 后端已实现 v2.1 的 CNY 总额 */
  totalCNY: number;
  totalCNYRateTime: number;
  /** ⭐ **v2.8** —— 未换汇的在途金额合计（CNY） */
  pendingSettleCNY?: number;
  /** ⭐ **v3.3** —— 未换汇的在途金额（分币种） */
  pendingSettleByCcy?: Record<string, { amount: number; dueDate?: string; ts?: number; count?: number }>;
  /** ⭐ **v3.3** —— 冻结金额合计（CNY） */
  frozenCNY?: number;
  /** ⭐ **v3.3** —— 持有市值合计（CNY） */
  marketValueCNY?: number;
  /** ⭐ **v3.3** —— 总资产合计（CNY）= 现金 + 市值 */
  totalAssetCNY?: number;
  /**
   * ⭐⭐ **2026-11-19** —— **账户总盈亏**（后端权威口径）。
   *
   * ## 实测响应（`GET /fund/wallet`）
   *
   * ```json
   * "pnl": {
   *   "floating": 1490,            // 浮动盈亏（持仓未卖出的部分）
   *   "realized": 358267.91,       // 已实现盈亏（卖出兑现的部分，已扣手续费）
   *   "total": 359757.91,         // 总盈亏 = floating + realized
   *   "floatingCNY": 1490,
   *   "realizedCNY": 358267.91,
   *   "totalCNY": 359757.91,
   *   "floatByCcy": { "CNY": 1490 },              // 分币种浮动盈亏
   *   "realizedByCcy": {                          // 分币种已实现盈亏
   *     "CNY": { "currency":"CNY", "gross":358620, "sellFee":352.09,
   *               "buyFee":0, "net":358267.91, "unknownQty":0, "symbols":2 }
   *   },
   *   "byCcy": {                                  // 分币种已实现盈亏（简版）
   *     "CNY": { "currency":"CNY", "gross":358620, "sellFee":352.09,
   *               "buyFee":0, "net":358267.91, "unknownQty":0, "symbols":2 }
   *   },
   *   "gross": 358620, "sellFee": 352.09, "buyFee": 0,
   *   "trusted": true, "unknownQty": 0, "sellQty": 1000,
   *   "truncated": false, "unknownCcy": []
   * }
   * ```
   *
   * ## 口径
   *
   * - **`total` = 浮动 + 已实现** ⇒ 资产卡片「总盈亏」应显示这个值；
   * - `floating` **只算持仓浮动部分**（旧的 `positions.summary.profit`）；
   * - `realized` 是**卖出已兑现**的盈亏（已扣手续费）。
   */
  pnl?: ApiWalletPnl | null;
  updatedAt: number;
}

/**
 * ⭐⭐ **2026-11-19** —— **账户总盈亏**（`GET /fund/wallet` 的 `data.pnl`）。
 *
 * ⚠️ **分币种已实现盈亏的两种形态**（后端两个字段内容相同）：
 * - `realizedByCcy` / `byCcy` → `Record<币种, 已实现明细>`
 * - `floatByCcy` → `Record<币种, 浮动盈亏数字>`
 */
export interface ApiWalletPnl {
  /** 浮动盈亏（持仓未卖出部分） */
  floating?: number;
  /** 已实现盈亏（卖出兑现部分，已扣手续费） */
  realized?: number;
  /** 总盈亏 = `floating` + `realized` */
  total?: number;
  /** 浮动盈亏（CNY 折算） */
  floatingCNY?: number;
  /** 已实现盈亏（CNY 折算） */
  realizedCNY?: number;
  /** 总盈亏（CNY 折算） */
  totalCNY?: number;
  /** 分币种浮动盈亏：`{ CNY: 1490 }` */
  floatByCcy?: Record<string, number>;
  /** 分币种已实现盈亏明细 */
  realizedByCcy?: Record<string, ApiRealizedByCcy>;
  /** 分币种已实现盈亏明细（简版，内容同 `realizedByCcy`） */
  byCcy?: Record<string, ApiRealizedByCcy>;
  /** 已实现盈亏总额（未扣费） */
  gross?: number;
  /** 卖出手续费 */
  sellFee?: number;
  /** 买入手续费 */
  buyFee?: number;
  /** 数据是否可信 */
  trusted?: boolean;
  /** 数量不明的持仓数 */
  unknownQty?: number;
  /** 已卖出的股数 */
  sellQty?: number;
  /** 是否被截断（分页保护） */
  truncated?: boolean;
  /** 未评级币种 */
  unknownCcy?: string[];
}

/** 分币种已实现盈亏明细 */
export interface ApiRealizedByCcy {
  currency: string;
  /** 卖出总额（未扣费） */
  gross?: number;
  /** 卖出手续费 */
  sellFee?: number;
  /** 买入手续费 */
  buyFee?: number;
  /** 净盈亏（已扣费） */
  net?: number;
  /** 数量不明的持仓数 */
  unknownQty?: number;
  /** 涉及标的数 */
  symbols?: number;
}

export interface ApiFxRate {
  from: string;
  to: string;
  rate: number;
}

/** ⚠️ 后端已按 v2.1 改为 CNY 基准 */
export interface ApiFxRates {
  base: string;
  rates: ApiFxRate[];
  serverTime: number;
  nextUpdateAt: number;
  stale: boolean;
}

export interface ApiPosition {
  code: string;
  name: string;
  market: 'CN' | 'HK' | 'US';
  qty: number;
  available: number;
  cost: number;
  /**
   * ⚠️ **现价** —— 后端 v3.2 返回的是 `currentPrice`，
   *    早期版本返回 `price`（两个都兼容读）。
   *
   * ⭐ **前端优先用后端给的现价**（2026-11-17）：
   *    持仓标的可能**不在行情表里**（新股 / 配售 / 停牌），
   *    此时前端 `findQuote()` 查不到 ⇒ 现价 0 ⇒ 市值/盈亏全 0
   *    ⇒ 用户看到「有持仓但什么都不显示」。
   */
  price?: number;
  /** 后端 v3.2 字段名 */
  currentPrice?: number;
  /** 后端 v3.2：是否拿到现价（false ⇒ 现价不可信，显示 `--`） */
  priced?: boolean;
  /** 后端 v3.2：现价来源（quote=行情 / stored=持仓表落库价） */
  currentPriceFrom?: string;
  /** 后端 v3.2：成本来源（position=持仓加权成本 / order_avg=已成交买单均价） */
  costFrom?: string;
  marketValue: number;
  profit: number;
  profitPct: number;
  /**
   * ⭐⭐ **2026-11-18** —— 后端 v3.2 字段名是 **`todayProfit`** / `todayProfitPct`
   *    （旧版叫 `dayProfit` / `dayProfitPct`）⇒ 两个都兼容读。
   *
   * 后端实测：
   * ```json
   * { "todayProfit": -760, "todayProfitPct": -4.68,
   *   "todayProfitFrom": "prev_close", "prevPrice": 16.25 }
   * ```
   */
  dayProfit?: number;
  dayProfitPct?: number;
  todayProfit?: number;
  todayProfitPct?: number;
  /** 后端 v3.2：昨收（旧版叫 `prevClose`） */
  prevPrice?: number;
  prevClose?: number;
  currency: string;
  /**
   * ⭐ **v2.8** —— T+1 锁定股数（当日买入、次日才可卖）。
   */
  lockedQty?: number;
  /** ⭐ **v2.8** —— 解锁时间（毫秒时间戳） */
  unlockAt?: number | null;
  /** ⭐ **v2.8** —— 解锁日期（`YYYY-MM-DD`） */
  unlockDate?: string | null;
}

/** ⚠️ 后端字段是 `positions`（文档写 `list`） */
export interface ApiPositions {
  userId: number;
  positions: ApiPosition[];
  /**
   * ⭐⭐ **2026-11-18** —— 汇总（**后端算好的权威合计**）。
   *
   * 实测响应：
   * ```json
   * { "marketValue": 468380,   // 持有总市值
   *   "profit": 363720,        // 总盈亏
   *   "profitPct": 347.53,     // 总盈亏率（%）
   *   "lockedQty": 1000,       // 总待解锁的持仓（股）
   *   "unpriced": 0 }          // 没拿到现价的持仓数（**不参与**上面三项合计）
   * ```
   *
   * ⚠️ 这是**全局**合计（跨市场 / 跨币种）⇒ 没有币种拆分。
   */
  summary?: {
    /** 持有总市值 */
    marketValue: number;
    /** 总盈亏 */
    profit: number;
    /** 总盈亏率（%） */
    profitPct: number;
    /** T+1 锁定股数合计 */
    lockedQty: number;
    /** ⭐ v3.2：拿不到现价的标的数 */
    unpriced?: number;
    /**
     * ⭐⭐ **2026-11-18** —— **总当日盈亏**（后端算好的权威值）。
     *
     * 后端实测：`{ "todayProfit": -760, "todayProfitCNY": -760 }`
     */
    todayProfit?: number;
    /** 当日盈亏（CNY 折算） */
    todayProfitCNY?: number;
    /**
     * ⭐⭐ **2026-11-18** —— **分币种合计**（`byCcy`）。
     *
     * 后端实测：
     * ```json
     * [{ "currency": "CNY", "count": 1, "marketValue": 15490,
     *    "profit": 1490, "todayProfit": -760, "todayProfitCNY": -760 }]
     * ```
     */
    byCcy?: {
      currency: string;
      count: number;
      marketValue?: number;
      profit?: number;
      profitPct?: number;
      todayProfit?: number;
      todayProfitCNY?: number;
    }[];
  };
}

/**
 * ⚠️ 后端字段是 `channels`（文档写 `list`）
 *
 * ⚠️ **2026-11-12 实测后端返回**：
 * ```json
 * { "id": 1, "label": "银行转账（港元 HKD）", "bank": "中国银行（香港）",
 *   "accountName": "华盛证券有限公司", "swift": "BKHKHKHH",
 *   "supportedCurrencies": ["HKD"], "arrivalTime": "1~2 个工作日",
 *   "accountNo": "012-345-678900-012-8800000012" }
 * ```
 *   - `id` 是**数字**（不是字符串）
 *   - `arrivalTime`（不是 `arrival`）
 *   - `supportedCurrencies` 是**数组**（后端会忽略 `currency` 查询参数
 *     ⇒ 前端需自己按这个字段过滤）
 *   - `accountNo` 是**完整账号**（原型的 `accountPrefix` 拼接逻辑已废弃）
 */
export interface ApiDepositChannel {
  id: string | number;
  label: string;
  bank: string;
  accountName: string;
  /** ⚠️ 后端实测**不返回**此字段（保留兼容） */
  accountPrefix?: string;
  /** ⚠️ **完整收款账号** */
  accountNo: string;
  swift: string;
  /** ⚠️ 后端字段名是 **`arrivalTime`** */
  arrivalTime?: string;
  /** ⚠️ 旧字段名（兼容） */
  arrival?: string;
  /** ⚠️ 后端字段（数组） */
  supportedCurrencies?: string[];
  currency?: string;
  min?: number;
}

export interface ApiDepositChannels {
  channels: ApiDepositChannel[];
}

/** ⚠️ 后端是**单个网络**结构（文档写 `networks` 数组） */
export interface ApiUsdtDepositConfig {
  network: 'TRC20' | 'ERC20';
  depositAddress: string;
  minAmount: number;
  confirmations: number;
  notice: string;
}

export type DepositStatus = 'reviewing' | 'arrived';
export type WithdrawStatus = 'reviewing' | 'arrived' | 'cancelled';

export interface ApiDepositOrder {
  /**
   * ⚠️ **2026-11-14 实测：后端返回的是数字**（`id: 30`），不是字符串。
   * ⇒ 类型放宽为 `string | number`（前端只做展示 / 列表 key，不做算术）。
   */
  id: string | number;
  /**
   * ⚠️ **2026-11-14 实测新增** —— `POST /fund/deposits` 会返回**订单号**，
   *   但 `GET /fund/deposits` **不返回**（只有 POST 有）。
   * ```json
   * { "id": 30, "orderSn": "C2026111406473175920b8a92ba00b48", ... }
   * ```
   */
  orderSn?: string;
  currency: string;
  amount: number;
  /** ⚠️ v2.1 快照字段（后端已实现） */
  amountCNY?: number;
  fxRate?: number;
  fxTime?: number;
  /**
   * ⚠️ **后端 `GET /fund/deposits` 实测不返回此字段**（2026-11-12）。
   *   ⇒ 前端按 `currency === 'USDT'` 兜底推断充值方式。
   */
  fee?: number;
  /** ⚠️ 后端 `GET /fund/deposits` 实测不返回此字段 */
  method?: 'bank' | 'usdt';
  /** ⚠️ 后端 `GET /fund/deposits` 实测不返回此字段 */
  network?: string;
  voucherImageId?: string;
  status: DepositStatus;
  /**
   * ⚠️ **2026-11-14 实测** —— `POST /fund/deposits` 返回时**没有** `createdAt` /
   *   `arrivedAt`（只有 `GET` 列表有）⇒ 可选。
   */
  createdAt?: number;
  arrivedAt?: number | null;
}

export interface ApiWithdrawOrder {
  id: string | number;
  currency: string;
  amount: number;
  amountCNY?: number;
  fxRate?: number;
  fxTime?: number;
  fee: number;
  method: 'bank' | 'usdt';
  network?: string;
  status: WithdrawStatus;
  createdAt: number;
  arrivedAt: number | null;
}

/** ⚠️ 后端字段是 `items`（文档写 `list`） */
/**
 * ⚠️ **后端接入（2026-11-12 实测）** —— `GET /fund/records` 的记录项结构。
 *
 * 后端实测返回：
 * ```json
 * { "id": 65, "kind": "deposit", "currency": "CNY", "amount": 1000,
 *   "status": "reviewing", "createdAt": 1794418720, "remark": "线上充值 1000 CNY" }
 * ```
 *
 * ⚠️ **类型字段是 `kind`，不是 `type`** —— 后端其它接口用 `type`，
 *   这个合并视图用 `kind` ⇒ 前端读 `type` 会全部拿到 `undefined`。
 * ⇒ 这里同时声明两个字段，兼容后端两种命名。
 */
export interface ApiFundRecords {
  items: {
    /** ⚠️ **2026-11-14 实测：后端返回的是数字**（`id: 30`） */
    id: string | number;
    /**
     * ⚠️ 后端实际字段是 **`kind`**（`deposit` / `withdraw`）。
     * `type` 是兼容别名（部分接口用 `type`）。
     */
    kind?: 'deposit' | 'withdraw';
    type?: 'deposit' | 'withdraw';
    currency: string;
    amount: number;
    amountCNY?: number;
    fee: number;
    method: string;
    network?: string;
    status: string;
    createdAt: number;
    arrivedAt: number | null;
    /** 后端附带的备注（如「线上充值 1000 CNY」） */
    remark?: string;
  }[];
}

export interface ApiExchange {
  id: string;
  from: string;
  to: string;
  fromAmount: number;
  toAmount: number;
  rate: number;
  fee: number;
  status: string;
  createdAt: number;
}

/** ⚠️ 后端是 `groups` 结构（按市场分组），与文档的 `list` 不同 */
export interface ApiFeeGroups {
  groups: {
    market: 'CN' | 'HK' | 'US';
    currency: string;
    fees: {
      id: string;
      code: string;
      name: string;
      side: 'buy' | 'sell';
      qty: number;
      price: number;
      amount: number;
      time: number;
      date: string;
      fees: { name: string; amount: number }[];
      total: number;
    }[];
  }[];
}

/* ================================================================== *
 * 6. 自选与个性化
 * ================================================================== */

export interface ApiWatchItem {
  code: string;
  name: string;
  market: 'CN' | 'HK' | 'US';
  p: number;
  prev: number;
  d: number;
  /**
   * ⚠️ **2026-11-14 实测**：后端返回的是**年份**（`2026000`），不是时间戳
   *   ⇒ 展示时会被 `toMs()` 判为无效 ⇒ 显示 `--`（可接受，不要当时间戳用）。
   */
  addedAt: number;
}

export interface ApiChannels {
  scope: string;
  order: string[];
}

export interface ApiPreferences {
  theme: 'white' | 'gray' | 'gold' | 'dark' | 'platinum';
  riseFall: 'redUp' | 'greenUp';
  fontSizeLevel: 'small' | 'normal' | 'large' | 'xlarge';
  /**
   * ⚠️ **后端 GET 返回的是字符串** `"1"` / `"0"`（不是布尔），
   *   但 `PUT` 接受布尔 ⇒ 读取时需自行转换。
   */
  pushEnabled: boolean | string;
  liveRefreshEnabled: boolean | string;
}

export interface ApiMessage {
  id: string;
  cat: 'trade' | 'system' | 'activity';
  title: string;
  body: string;
  ts: number;
  read: boolean;
}

export interface ApiMessages {
  list: ApiMessage[];
  total: number;
  unreadCount: number;
}

/* ================================================================== *
 * 7. 资讯与内容
 * ================================================================== */

export interface ApiNewsItem {
  id: string;
  title: string;
  tag: string;
  time: string;
  publishAt: number;
  thumb: string;
  thumbUrl?: string;
  bg: string[];
  top?: string;
  down: boolean;
  content?: string;
  /** ⚠️ **后端接入（2026-11-12）** —— 详情接口额外返回的字段 */
  source?: string;
  summary?: string;
  banner?: string | null;
  /** 文末相关个股（`GET /news/{id}` 的 `related[]`） */
  related?: { code: string; name: string; price?: number; changePct?: number }[];
}

export interface ApiLiveNews {
  m: string;
  imp: number;
  t: string;
  rel: string[];
  ts: number;
}

export interface ApiFlash {
  tm: string;
  m: string;
  imp: number;
  h: string;
  p: string;
  rel: string[];
}

export interface ApiEarnings {
  dayOffset: number;
  date: string;
  name: string;
  code: string;
  slot: string;
  eps: string;
  rev: string;
}

/**
 * ⚠️ **财报前瞻**（`GET /news/earnings-preview`）—— 结构与**财报日历**不同！
 *
 * 后端实测返回（**单个对象**，不是数组）：
 * ```json
 * { "code": "AAPL", "name": "苹果", "when": "11-12 盘后发布",
 *   "rev": 8.2, "profit": 11.4, "preview": "服务毛利率创历史新高…", "logoText": "AAPL" }
 * ```
 *
 * ⚠️ 注意与 `ApiEarnings`（财报**日历**，`/news/earnings-calendar`）区分：
 *   - 日历：数组，字段 `dayOffset/date/slot/eps/rev`
 *   - 前瞻：单对象，字段 `when/rev(number)/profit(number)/preview/logoText`
 */
export interface ApiEarningsPreview {
  code: string;
  name: string;
  /** 发布时间描述（`11-12 盘后发布`） */
  when: string;
  /** 预估营收增速（**数字**，百分比） */
  rev: number;
  /** 预估净利润增速（**数字**，百分比） */
  profit: number;
  /** 前瞻标题 */
  preview?: string;
  /** Logo 文本（无图标时用） */
  logoText?: string;
}

/* ------------------------------------------------------------------ *
 * 6.11 ~ 6.14 财报提醒（`/user/earnings-remind`）
 * ------------------------------------------------------------------ */

/** 单条财报提醒 */
export interface ApiEarningsRemind {
  /** 提醒 ID（字符串型，后端返回 `"1"`） */
  id: string;
  /** 标的代码（`AAPL` / `00700`） */
  code: string;
  /** 标的名称（后端填充） */
  name: string;
  /** 财报日期 `YYYY-MM-DD` */
  dayDate: string;
  /** 盘前 / 盘后 */
  slot: string;
  /** 提前天数 */
  ahead: number;
  /** 提醒时间戳（毫秒） */
  remindTime: number;
  /** 是否已推送 */
  pushed: boolean;
  /** 是否开启 */
  enabled: boolean;
}

/** 6.12 新增财报提醒的返回 */
export interface ApiEarningsRemindResult {
  /** 本次是否新建（`false` 表示已存在） */
  created: boolean;
  /** 是否已存在 */
  alreadyExist: boolean;
  remind: ApiEarningsRemind;
}

export interface ApiActivity {
  id: string;
  title: string;
  desc: string;
  deadline: string;
  colors: string[];
  joined: boolean;
  banner?: string | null;
}

export interface ApiBanner {
  id: string;
  tag: string;
  ico: string;
  title: string;
  desc: string;
  go: string;
  bg: string[];
  image?: string;
  order: number;
  enabled: boolean;
}

export interface ApiFaq {
  q: string;
  a: string;
}

export interface ApiChatResult {
  answer: string;
  matched: boolean;
  suggestions: string[];
}

/* ================================================================== *
 * 8. 配置
 * ================================================================== */

export interface ApiFeeRates {
  note: string;
  list: {
    market: string;
    currency: string;
    items: { name: string; rate: number; min?: number; note?: string; unit?: string }[];
  }[];
}

export interface ApiMarginRules {
  list: { label: string; value: string }[];
}

export interface ApiMarginTargets {
  list: { code: string; name: string; ratio: number }[];
}

export interface ApiShortPool {
  list: { code: string; name: string; lendQty: number; fee: number }[];
}

/* ================================================================== *
 * 交易时段（`GET /config/trade-time`）
 * ================================================================== */

/**
 * ⭐⭐ **2026-11-18** —— 单个时段（集合竞价 / 连续交易）。
 *
 * 后端同时给**墙钟字符串**（`"09:15"`）与**绝对时间戳**（`startTs` / `endTs` / `matchTs`）。
 *
 * ⚠️ **优先用 `*Ts`** —— 它是后端按**该市场时区**算好的绝对 UTC 毫秒，
 *    不受设备本地时区影响（前端自己按本地时区解析 `"09:15"` 会在非 UTC+8 设备上算错）。
 */
export interface ApiTradeTimeWindow {
  /** 开始墙钟（`"09:15"`） */
  start?: string;
  /** 结束墙钟（`"09:25"`） */
  end?: string;
  /** 集合竞价撮合时刻墙钟（`"09:25"`） */
  match?: string;
  /** 开始时刻（UTC 毫秒） */
  startTs?: number;
  /** 结束时刻（UTC 毫秒） */
  endTs?: number;
  /** 撮合时刻（UTC 毫秒） */
  matchTs?: number;
}

/**
 * ⭐⭐ **2026-11-18** —— 单个市场的交易时段配置。
 *
 * 实测响应（`GET /config/trade-time`）：
 * ```json
 * { "name": "A股", "tz": "Asia/Shanghai", "date": "2025-11-18",
 *   "isTradeDate": true, "nextTradeDate": "2025-11-19",
 *   "auction": {
 *     "open":  { "start":"09:15","end":"09:25","match":"09:25",
 *                "startTs":1763428500000,"endTs":1763429100000,"matchTs":1763429100000 },
 *     "close": { "start":"14:57","end":"15:00","match":"15:00",
 *                "startTs":1763449020000,"endTs":1763449200000,"matchTs":1763449200000 } },
 *   "trading": [
 *     { "index":0,"start":"09:30","end":"11:30","startTs":1763429400000,"endTs":1763436600000 },
 *     { "index":1,"start":"13:00","end":"14:57","startTs":1763442000000,"endTs":1763449020000 } ],
 *   "noCancelWindow": ["09:20-09:25","14:57-15:00"],
 *   "holidays": ["2026-01-01","2026-02-16"] }
 * ```
 */
export interface ApiTradeTimeMarket {
  /** 市场名（`A股` / `港股` / `美股`） */
  name?: string;
  /** 时区（`Asia/Shanghai`） */
  tz?: string;
  /** 该时区下的当天日期（`YYYY-MM-DD`） */
  date?: string;
  /** 当天是否交易日 */
  isTradeDate?: boolean;
  /** 下一交易日（`YYYY-MM-DD`） */
  nextTradeDate?: string;
  /** 集合竞价（开盘 / 收盘） */
  auction?: {
    open?: ApiTradeTimeWindow;
    close?: ApiTradeTimeWindow;
  };
  /** 连续交易时段（上午 / 下午） */
  trading?: ApiTradeTimeWindow[];
  /** 不可撤单的窗口（如 `09:20-09:25`） */
  noCancelWindow?: string[];
  /** 休市日（`YYYY-MM-DD`） */
  holidays?: string[];
}

/**
 * ⭐⭐ **2026-11-18** —— `GET /config/trade-time` 响应。
 *
 * ```json
 * { "serverTime": 1763424000000, "timezone": "Asia/Shanghai",
 *   "settle": { "enable": true,
 *     "CN": { "pos": 1, "fund": 1 }, "HK": { "pos": 0, "fund": 2 },
 *     "US": { "pos": 0, "fund": 1 } },
 *   "markets": { "CN": { ... }, "HK": { ... }, "US": { ... } } }
 * ```
 */
export interface ApiTradeTime {
  /** 后端当前时间（UTC 毫秒） */
  serverTime?: number;
  /** 服务端时区 */
  timezone?: string;
  /** T+1 交收规则（各市场：持仓交收天数 / 资金交收天数） */
  settle?: {
    enable?: boolean;
    CN?: { pos?: number; fund?: number };
    HK?: { pos?: number; fund?: number };
    US?: { pos?: number; fund?: number };
  };
  /** 各市场交易时段 */
  markets?: Partial<Record<'CN' | 'HK' | 'US', ApiTradeTimeMarket>>;
}

/**
 * ⚠️ **2026-11-12 实测后端返回**（`GET /config/placements`）：
 * ```json
 * { "code": "90001", "name": "星海智能 基石配售", "market": "HK",
 *   "subCode": "920001", "price": 32.8, "winRate": 12.5,
 *   "total": "5,000万股", "totalShares": 50000000,
 *   "onlineShares": 12000000, "placeShares": 100000,
 *   "sector": "半导体", "industryPe": 45.32, "lockMonths": 12,
 *   "subLimit": 1, "progress": 72, "deadline": "10-28", "subscribed": false }
 * ```
 *
 * ⚠️ **v2.6 新增字段**（原类型里全缺）：`subCode` / `totalShares` /
 *   `onlineShares` / `placeShares` / `sector` / `industryPe` /
 *   `lockMonths` / `subLimit`。
 *   其中 `subLimit > 1` 表示该标的可**分多次认购**（认购时需传 `shares`）。
 */
/**
 * ⭐ **v2.6：行情订阅结果**（`POST /user/sub`）
 *
 * 实测后端返回：
 * ```json
 * { "action": "sub", "list": [{ "code": "600519", "type": "sina", "subscribed": true }],
 *   "invalid": [] }
 * ```
 */
export interface ApiQuoteSubResult {
  action: 'sub' | 'unsub';
  list: { code: string; type: string; subscribed: boolean }[];
  /** 后端无法识别的代码 */
  invalid: string[];
}

export interface ApiPlacement {
  code: string;
  name: string;
  market: string;
  /** ⭐ v2.6：子代码（申购代码） */
  subCode?: string;
  price: number;
  winRate: number;
  /** 发行总数（文本，如「5,000万股」） */
  total: string;
  /** ⭐ v2.6：发行总数（股） */
  totalShares?: number;
  /** ⭐ v2.6：网上发行数量（股） */
  onlineShares?: number;
  /** ⭐ v2.6：每次允许认购数量（股） */
  placeShares?: number;
  /** ⭐ v2.6：所属行业 */
  sector?: string;
  /** ⭐ v2.6：行业市盈率 */
  industryPe?: number;
  /** ⭐ v2.6：锁定期（月） */
  lockMonths?: number;
  /** ⭐ v2.6：可认购次数上限（>1 ⇒ 需传 `shares`） */
  subLimit?: number;
  progress: number;
  deadline: string;
  subscribed: boolean;
}

/**
 * ⭐ **v2.6：我的配售申购**（`GET /config/placements/my`）
 *
 * 实测后端返回：
 * ```json
 * { "list": [], "stats": { "totalCount": 0, "pendingCount": 0,
 *   "approvedCount": 0, "rejectedCount": 0,
 *   "totalShares": 0, "totalAmount": 0, "lockedShares": 0 } }
 * ```
 */
export interface ApiPlacementMine {
  list: ApiPlacementSub[];
  /**
   * ⚠️ **v2.8 实测（2026-11-14）** —— 后端 `stats` 字段已改口径：
   * `frozenAmount` / `payAmount` / `invested` / `wonCount` /
   * `paidCount` / `positionCount` / `totalCount`
   *
   * ⇒ **不再有** `pendingCount`/`approvedCount`/`rejectedCount`/
   *   `totalShares`/`totalAmount`/`lockedShares`。
   */
  stats: {
    /** 冻结金额 */
    frozenAmount: number;
    /** 待认缴金额 */
    payAmount: number;
    /** 已投入金额 */
    invested: number;
    /** 中签数 */
    wonCount: number;
    /** 已认缴数 */
    paidCount: number;
    /** 已转持仓数 */
    positionCount: number;
    /** 总数 */
    totalCount: number;
  };
}

/** ⭐ **v2.6**：单条配售申购记录 *
 *
 * ⚠️ **2026-11-12 实测** —— 后端返回的是：
 * ```json
 * { "id": 8, "code": "90002", "subCode": "", "name": "云图数据 锚定配售",
 *   "market": "", "sector": "", "price": 15.6, "industryPe": 0,
 *   "shares": 400000, "amount": 6240000, "subCount": 2,
 *   "status": 0, "statusName": "待审核", "auditRemark": "",
 *   "lockMonths": 6, "subscribedAt": 2026, "auditAt": 2026 }
 * ```
 * ⇒ `status` 是**数字**（0=待审核 / 1=已通过 / 2=已拒绝），**不是**字符串！
 *   （前端原按 `'pending' | 'approved' | 'rejected'` 处理 ⇒ 永远落到兜底文案）
 * ⇒ 另外 `subscribedAt` / `auditAt` 后端给的是**年份**（2026），不是时间戳。
 */
export interface ApiPlacementSub {
  id?: string | number;
  code: string;
  name?: string;
  market?: string;
  subCode?: string;
  /** ⭐ v2.8：正股代码（转持仓时用） */
  sCode?: string;
  price?: number;
  /**
   * 认购数量（股）
   *
   * ⚠️ **2026-11-14 实测** —— `GET /config/placements/my` 返回的是
   * **`subShares` / `subAmount`**（不是 `shares` / `amount`）⇒
   * 前端原来读 `shares`/`amount` 永远拿不到值。
   */
  shares?: number;
  subShares?: number;
  /** 认购金额（后端字段名 `subAmount`） */
  amount?: number;
  subAmount?: number;
  /** ⭐ v2.8：获配股数 */
  allotShares?: number;
  /** ⭐ v2.8：获配股数文本（如「10万」） */
  allotText?: string;
  /** ⭐ v2.8：获配金额 */
  allotAmount?: number;
  /** 已认购次数 */
  subCount?: number;
  /**
   * ⚠️ **数字状态** —— `0` 待审核 / `1` 已通过 / `2` 已拒绝。
   * （兼容后端未来改成字符串，故联合类型。）
   */
  status?: number | string;
  /** 后端已本地化的状态文案（如「待审核」） */
  statusName?: string;
  /** ⭐ v2.8：五阶段进度 `1申购 2中签 3认缴 4转持仓`（后端 `stage`） */
  stage?: number;
  /** ⭐ v2.8：是否可撤销 */
  canCancel?: boolean;
  /** ⭐ v2.8：是否可认缴 */
  canPay?: boolean;
  /** ⭐ v2.8：冻结金额 */
  frozenAmount?: number;
  /** ⭐ v2.8：认缴截止时间（毫秒时间戳，`null` = 不限） */
  payEndAt?: number | null;
  /** ⭐ v2.8：认缴时间（毫秒时间戳） */
  payAt?: number | null;
  /** ⭐ v2.8：转持仓时间（毫秒时间戳） */
  posAt?: number | null;
  /** ⭐ v2.8：持仓 id */
  posId?: number;
  /** ⭐ v2.8：资金状态（`0` 未冻结 / `1` 已冻结 / `2` 已扣款） */
  fundState?: number;
  /** 审核备注 */
  auditRemark?: string;
  /** 认购时间（后端返回**年份**，非时间戳） */
  subscribedAt?: number | string;
  /** 审核时间（后端返回**年份**，非时间戳） */
  auditAt?: number | string;
  lockMonths?: number;
}

/**
 * ⚠️ **2026-11-14 全接口实测** —— `GET /ipo/list` 的字段类型与文档不一致。
 *
 * 实测返回：
 * ```json
 * { "code":"02718","name":"星海智能","market":"HK","price":"32.80","lot":200,
 *   "fee":"6,626.13","end":"10-29 12:00","list":"11-03","status":"可认购",
 *   "gain":null,"oversub":null }
 * { "code":"07638", ... "status":"可认购", "oversub":"850倍" }   ← ⚠️ 是**字符串**
 * { "code":"02512", ... "status":"首日收盘 +32.5", "oversub":"1180倍" }  ← ⚠️ status 不是枚举
 * ```
 *
 * ⚠️ **两处接错**：
 *  1. `oversub` 是**字符串**（`"850倍"` / `null`），**不是** `number`。
 *     ⇒ 前端 `${i.oversub}倍` 会渲染成「850倍倍」。
 *  2. `status` 除 `可认购` / `待上市` 外，还有**首日表现文案**（`首日收盘 +32.5`）。
 *     ⇒ 前端 `i.st === '已上市'` 的筛选**永远筛不出已上市的新股**。
 */
export interface ApiIpoItem {
  code: string;
  name: string;
  market: string;
  price: string;
  lot: number;
  fee: string;
  end: string;
  list: string;
  /**
   * ⚠️ **实测值不止三种** —— 还可能是首日表现文案（`首日收盘 +32.5`）。
   */
  status: '可认购' | '待上市' | '已上市' | (string & {});
  gain: number | null;
  /** ⚠️ **实测是字符串**（`"850倍"`）或 `null` —— 不是数字 */
  oversub: string | number | null;
  /**
   * ⭐ **v2.8（2026-11-14 实测）** —— 后端**权威**的可认购标记。
   * 后端按服务器时间 + 截止时间判定 ⇒ 前端不再自己猜。
   */
  canSub?: boolean;
  /** ⭐ v2.8：申购截止时间（后端返回，目前实测为 `null`） */
  subEndAt?: number | null;
  /** ⭐ v2.8：上市时间（后端返回，目前实测为 `null`） */
  listAt?: number | null;
  /** ⭐ v2.8：后端服务器时间（毫秒时间戳） */
  serverTime?: number;
}

export interface ApiIpoList {
  list: ApiIpoItem[];
  stats: Record<string, number>;
  /** ⭐ v2.8：后端服务器时间（毫秒时间戳） */
  serverTime?: number;
}

/**
 * ⭐ **v2.8 新增** —— IPO 认购状态枚举（后端 `IpoFlowService::TEXT`）。
 *
 * ⚠️ **2026-11-14 实测修正** —— 旧类型只写了 3 个（`pending`/`won`/`lost`），
 *   但后端 v2.8 实际有 **9 个**状态，且 `pending` 的文案是「已认购待审核」
 *   （**不是**「待中签」）。
 *
 * ```text
 * pending   已认购待审核  stage=1  canCancel=true  canPay=false
 * won       已中签待认缴  stage=2  canCancel=false canPay=true
 * lost      未中签        stage=2  （终态）
 * rejected  认购无效      stage=2  （终态）
 * paid      已认缴待上市  stage=3  canPay=false
 * listed    已上市        stage=4  （终态）
 * forfeit   逾期未认缴    stage=2  （终态）
 * cancelled 已撤销        stage=1  （终态）
 * ```
 */
export type ApiIpoStatus =
  | 'pending'
  | 'won'
  | 'lost'
  | 'rejected'
  | 'paid'
  | 'listed'
  | 'forfeit'
  | 'cancelled';

/** ⭐ **v2.8**：单条 IPO 认购记录（`GET /ipo/my` 的 `list[]`） */
export interface ApiIpoMineItem {
  /** 后端业务 id（`IPO` + 日期 + 4 位序号），用于展示；**不是**数据库主键 */
  id: string;
  /** ⭐ **v2.8**：数据库主键 —— `POST /ipo/cancel` / `POST /ipo/pay` 的入参 */
  dbId: number;
  orderSn: string;
  code: string;
  /** 原始代码（含市场前缀，如 `sh688799`） */
  rawCode?: string;
  name: string;
  price: number;
  lot: number;
  lots: number;
  shares: number;
  amount: number;
  /** 获配手数 */
  allotLots: number;
  /** 获配股数 */
  allotShares: number;
  /** 获配金额 */
  allotAmount: number;
  status: ApiIpoStatus;
  /** 后端已本地化的状态文案（如「已中签待认缴」） */
  statusName: string;
  /** ⭐ **v2.8**：四阶段进度 `1认购 2审核 3认缴 4上市` */
  stage: number;
  result: string | null;
  /** 冻结金额 */
  frozenAmount: number;
  /** ⭐ **v2.8**：是否可撤销（仅 `pending`） */
  canCancel: boolean;
  /** ⭐ **v2.8**：是否可认缴（仅 `won` 且未过截止） */
  canPay: boolean;
  /** 认缴截止时间（毫秒时间戳，`null` 表示不限） */
  payDeadline: number | null;
  auditRemark: string;
  auditedAt: number;
  paidAt: number;
  listedAt: number;
  posId: number;
  currency: string;
  createdAt: number;
}

export interface ApiIpoMine {
  list: ApiIpoMineItem[];
  stats: {
    /** 冻结金额 */
    frozenAmount: number;
    /** 待认缴金额 */
    payAmount: number;
    /** 已投入 */
    invested: number;
    /** 中签数 */
    wonCount: number;
    /** 已上市数 */
    listedCount: number;
    /** 总数 */
    totalCount: number;
  };
}

/** ⭐ **v2.8** —— `GET /fund/settle` 的 T+1 交收结构 */
export interface ApiSettle {
  /** 后端是否开启 T+1 交收 */
  enable: boolean;
  /** 各市场的交收规则（实测 CN 股票 T+1 / HK 股票 T+0 / HK 资金 T+2） */
  rules: Record<string, { posDays: number; fundDays: number }>;
  /** 在途资金 */
  funds: unknown[];
  /** 锁定持仓 */
  positions: unknown[];
  /** 在途明细（待交收） */
  items: unknown[];
  /** 已交收明细 */
  done: unknown[];
  summary: {
    /** 在途资金合计 */
    fundTotal: number;
    /** 锁定股数合计 */
    lockedQtySum: number;
    /** 在途笔数 */
    pendingCount: number;
  };
}

/**
 * ⭐ **v2.8** —— `GET /ipo/my` 的 `status` 查询参数
 *
 * ⚠️ **2026-11-15 实测** —— 以下 9 个值**全部生效**（各自返回对应子集）：
 * `all` / `pending` / `won` / `lost` / `paid` / `listed` / `rejected` /
 * `forfeit` / `cancelled`
 *
 * ⚠️ **传未知值 ⇒ 后端忽略过滤、返回全量**（实测 `?status=bogus` ≡ `?status=all`）
 * ⇒ 前端的「三态」分段**必须在前端筛**，不能靠这个参数。
 */
export type ApiIpoMineStatus =
  | 'all'
  | 'pending'
  | 'won'
  | 'lost'
  | 'paid'
  | 'listed'
  | 'rejected'
  | 'forfeit'
  | 'cancelled';

/**
 * ⭐ **v2.8** —— `GET /config/placements/my` 的 `status` 查询参数
 *
 * ⚠️ **2026-11-15 实测** —— 后端支持：
 * `all` / `pending` / `won` / `paid` / `position` / `rejected` / `void`
 *
 * ⚠️ 旧值 `approved` 文档说「仍兼容（应等于 `won`）」，**实测恒返回空** ⇒ 不再使用。
 *
 * ⚠️ **传未知值 ⇒ 后端忽略过滤、返回全量**（实测 `?status=bogus` ≡ `?status=all`）
 * ⇒ 前端的「三态」分段**必须在前端筛**，不能靠这个参数。
 */
export type ApiPlacementMineStatus =
  | 'all'
  | 'pending'
  | 'won'
  | 'paid'
  | 'position'
  | 'rejected'
  | 'void';

export interface ApiDoc {
  title: string;
  paragraphs: string[];
}

export interface ApiAppInfo {
  version: string;
  latestVersion: string;
  forceUpdate: boolean;
  updateUrl: string;
  updateNote: string;
  contact: { hotline: string; email: string; wechat: string };
}

/* ================================================================== *
 * 9. 文件
 * ================================================================== */

export interface ApiFileInfo {
  fileId: string;
  url: string;
  scene?: string;
  width?: number;
  height?: number;
  size?: number;
  mimeType?: string;
  createdAt?: number;
}
