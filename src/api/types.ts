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
   * ⚠️ **后端涨跌幅（%）**（2026-11-13）
   *
   * ⚠️ 后端的 `prev`（昨收）字段**不可信**（CN/HK 100% `p == prev`），
   *   但 `change` 是**正确的涨跌幅百分比**（已用盘口买一价交叉验证）。
   * ⇒ 前端涨跌幅必须用这个字段，不能用 `p - prev` 自算。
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
  marketCap: number;
  /** 格式化市值文本 */
  mktCap: string;
  pe: number;
  turnover: number;
  sector: string;
  weight: number;
}

export interface ApiIndex {
  code: string;
  name: string;
  mkt: 'CN' | 'HK' | 'US';
  p: number;
  prev: number;
  d: number;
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

export interface ApiDistribution {
  market: string;
  items: { label: string; count: number }[];
}

export interface ApiSector {
  name: string;
  change: number;
  leader: string;
}

export interface ApiSectorDetail {
  name: string;
  change: number;
  leader: string;
  up: number;
  down: number;
  inflow: string;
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
}

export interface ApiFundFlowRank {
  code: string;
  name: string;
  main: number;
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
  }[];
  /** ⚠️ 后端已实现 v2.1 的 CNY 总额 */
  totalCNY: number;
  totalCNYRateTime: number;
  updatedAt: number;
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
  price: number;
  marketValue: number;
  profit: number;
  profitPct: number;
  dayProfit: number;
  dayProfitPct: number;
  currency: string;
}

/** ⚠️ 后端字段是 `positions`（文档写 `list`） */
export interface ApiPositions {
  userId: number;
  positions: ApiPosition[];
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
  id: string;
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
  createdAt: number;
  arrivedAt: number | null;
}

export interface ApiWithdrawOrder {
  id: string;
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
    id: string;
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
  stats: {
    totalCount: number;
    pendingCount: number;
    approvedCount: number;
    rejectedCount: number;
    totalShares: number;
    totalAmount: number;
    lockedShares: number;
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
  price?: number;
  /** 认购数量（股） */
  shares?: number;
  /** 认购金额 */
  amount?: number;
  /** 已认购次数 */
  subCount?: number;
  /**
   * ⚠️ **数字状态** —— `0` 待审核 / `1` 已通过 / `2` 已拒绝。
   * （兼容后端未来改成字符串，故联合类型。）
   */
  status?: number | string;
  /** 后端已本地化的状态文案（如「待审核」） */
  statusName?: string;
  /** 审核备注 */
  auditRemark?: string;
  /** 认购时间（后端返回**年份**，非时间戳） */
  subscribedAt?: number | string;
  /** 审核时间（后端返回**年份**，非时间戳） */
  auditAt?: number | string;
  lockMonths?: number;
}

export interface ApiIpoItem {
  code: string;
  name: string;
  market: string;
  price: string;
  lot: number;
  fee: string;
  end: string;
  list: string;
  status: '可认购' | '待上市' | '已上市';
  gain: number | null;
  oversub: number | null;
}

export interface ApiIpoList {
  list: ApiIpoItem[];
  stats: Record<string, number>;
}

export interface ApiIpoMine {
  list: {
    id: string;
    code: string;
    name: string;
    lots: number;
    amount: number;
    status: 'pending' | 'won' | 'lost';
    result: string | null;
    createdAt: number;
  }[];
  stats: { frozenAmount: number; wonCount: number; totalCount: number };
}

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
