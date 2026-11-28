/** 导航路由类型定义 */

/** 5 个主 Tab */
export type MainTabKey = 'market' | 'watch' | 'open' | 'news' | 'me';

/** 市场（与 `types/market.ts` 的 `MarketKey` 一致） */
export type MarketKey = 'CN' | 'HK' | 'US';

/** 根栈路由 */
export type RootStackParamList = {
  Tabs: undefined;
  /** 个股 / 指数详情 */
  Detail: { code: string };
  /** 搜索 */
  Search: { market?: MarketKey } | undefined;
  /** 二级功能页 */
  Feature: { name: string };
  /** 下单面板 */
  Trade: { code?: string; side?: 'buy' | 'sell'; market?: string };
  /** 新股中心（可指定初始 Tab：`subscribe` / `mine`） */
  Ipo: { tab?: 'subscribe' | 'mine' } | undefined;
  /** 设置 */
  Settings: undefined;
  /** 账户中心（可指定初始 Tab：`cards` 银行卡 / `addr` USDT 地址） */
  AccountCenter: { tab?: 'cards' | 'addr' } | undefined;
  /** 消息中心 */
  Messages: undefined;
  /** 登录 / 注册弹层 */
  Auth: undefined;
  /**
   * 开户流程
   * @param step 指定起始步骤（0 实名认证 / 1 银行卡绑定 / 2 风险测评）——
   *             用于「我的」页的「开户进度」点击后**直接跳到对应步骤**。
   */
  OpenAccount: { step?: number } | undefined;
  /** 开户落地页 */
  OpenLanding: undefined;
  /** 关于 */
  About: undefined;
  /** 协议文档（用户协议 / 隐私政策 / 风险披露声明） */
  Doc: { title: string; /** ⚠️ 后端接入 —— 协议类型（`userAgreement` / `privacyPolicy` / `riskDisclosure`） */ type?: string };
  /** 横屏行情宽表 */
  Landscape: undefined;

  /* ---------------- 资金类 ---------------- */
  /** 我的资金 */
  MyFunds: undefined;
  /** 资金存入 */
  Deposit: undefined;
  /** 资金提取 */
  Withdraw: undefined;
  /** 资金转换（货币兑换 / 账户划转 / 兑换记录） */
  Convert: { mode?: 'convert' | 'exchange' } | undefined;
  /**
   * 充值 / 提现订单 —— 用户需求 1 / 2
   * @param kind `deposit`（充值订单）/ `withdraw`（提现订单）/ `all`（资金记录，用户需求 2）
   */
  FundOrders: { kind: 'deposit' | 'withdraw' | 'all' } | undefined;
  /**
   * 费用明细
   *
   * ⚠️ **2026-11-26** —— 可带 `currency`，跳过去自动选中对应市场分段
   *    （原型 `openFeat('费用明细','${cur}')` 就是传当前币种）。
   */
  FeeDetail: { currency?: 'CNY' | 'HKD' | 'USD' } | undefined;

  /* ---------------- 交易类 ---------------- */
  /** 交易大厅 */
  TradingHall: undefined;
  /** 我的订单 */
  MyOrders: undefined;
  /** 融资融券（仅 A股） */
  Margin: undefined;
  /** 战略配售 */
  StrategicPlacement: undefined;
  /** 大宗交易 */
  BlockTrade: undefined;
  /** 盘前盘后榜（美股） */
  PrePostMarket: undefined;
  /** 资金流向（可指定初始市场，不传默认 A股） */
  FundFlow: { market?: MarketKey } | undefined;

  /* ---------------- 服务类 ---------------- */
  /** 在线客服 */
  CustomerService: undefined;
  /**
   * 在线客服（**App 内嵌 WebView** 打开客服官网）
   *
   * ⚠️ **2026-11-19 用户需求** —— 「在线客服」改为在 App 内部打开
   *    （客服官网地址从后台 `GET /index/config` 的 `kfserver` 取），不跳系统浏览器。
   */
  CustomerServiceWeb: undefined;
  /** 活动中心 */
  Activities: undefined;
  /** 交易权限（港股 / 美股） */
  TradePermission: undefined;
  /** 交易权限说明 */
  TradePermissionDoc: undefined;
  /** 帮助中心 */
  HelpCenter: undefined;

  /* ---------------- 行情扩展 ---------------- */
  /** 轮证中心 */
  WarrantCenter: undefined;
  /** 数仓分析（CCASS） */
  Ccass: undefined;
  /** 榜单 */
  Rank: undefined;
  /** 港股 ADR */
  Adr: undefined;
  /** OTC 市场 */
  Otc: undefined;
  /** 期权榜单 */
  OptionBoard: undefined;
  /** 行业板块 */
  /**
   * ⭐⭐ **2026-11-28** —— 支持**直接打开某个板块的详情**。
   *
   * 原型 `openSector(n, v, lead)` 是**点哪个板块就进哪个板块的详情**
   * ⇒ 市场页的板块卡片应直接进详情，而不是先进列表。
   *
   * ⚠️ 不传 `sector` ⇒ 显示板块**列表**（旧行为）。
   */
  Sector: {
    sector?: { name: string; change: number; leader: string };
  };
  /** 财报日历 */
  EarningsCalendar: undefined;
  /** 频道管理 */
  ChannelManage: { scope?: 'market' | 'watch' | 'news' };
  /** 管理自选 */
  ManageWatchlist: undefined;
  /** 资讯详情（文章） */
  Article: { title: string; /** ⚠️ 后端接入 —— 资讯 ID（`GET /news/{id}`），无则用静态正文 */ id?: string };
};

export const MAIN_TABS: { key: MainTabKey; label: string }[] = [
  { key: 'market', label: '市场' },
  { key: 'watch', label: '自选' },
  { key: 'open', label: '交易' },
  { key: 'news', label: '动态' },
  { key: 'me', label: '我的' },
];
