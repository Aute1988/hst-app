/**
 * 全局状态（替代原型中的全局 `S` 对象 + localStorage）
 *
 * 原型状态字段对照：
 *   S.logged / S.phone / S.email / S.org  -> user
 *   S.opened                             -> account
 *   S.watch                              -> watchlist
 *   S.orders                             -> orders
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { MarketKey } from '../types/market';
import { clearRemoteFunds } from '../api/remoteCache';

export interface UserState {
  logged: boolean;
  phone: string;
  email: string;
  org: string;
  /** 昵称 */
  nickname?: string;
  /** 预设头像索引 0-5，未设置表示使用默认 */
  avatar?: number;
  /**
   * ⚠️ **自定义头像图片 URL**（2026-11-14）。
   *
   * 后端 `PUT /user/profile/avatar` 实测**只认 `avatar` 索引 0~5**，
   *   传 `avatarImageId` / `avatarUrl` 会被**静默忽略并重置为 0**
   *   ⇒ 图片头像只能**先本地持久化**（后端修好后自动生效）。
   *
   * 非空 ⇒ 全站头像位优先渲染这张图片。
   */
  avatarUrl?: string;
  /** 是否已设置登录密码 */
  hasPassword?: boolean;
  /**
   * ⚠️ 用户需求 1：是否已设置**资金密码**
   * —— 开户流程中设置；提现时需要输入；设置页可修改。
   */
  hasFundPassword?: boolean;
}

/**
 * 提现订单状态 —— 用户需求 4
 *
 * 三个状态：**已取消 / 待审核 / 已到账**
 */
export type WithdrawStatus = 'cancelled' | 'reviewing' | 'arrived';

/** 提现订单 */
export interface WithdrawOrderItem {
  id: string;
  /** 币种 */
  currency: 'CNY' | 'HKD' | 'USD' | 'USDT';
  /** 提现金额 */
  amount: number;
  /** 手续费 */
  fee: number;
  /** 到账方式：银行卡 / 链上地址 */
  method: 'bank' | 'usdt';
  /** 提现网络（USDT 时有值） */
  network?: 'TRC20' | 'ERC20';
  /** 状态 */
  status: WithdrawStatus;
  /** 提交时间 */
  createdAt: number;
  /**
   * ⚠️ 用户需求 2：提现订单要显示「**到账时间**」
   * —— 已到账时才有值（`arrivedAt`）。
   */
  arrivedAt?: number;
}

/**
 * 充值订单状态 —— 用户需求 1
 *
 * 两个状态：**审核中 / 已到账**
 */
export type DepositStatus = 'reviewing' | 'arrived';

/** 充值订单 */
export interface DepositOrderItem {
  id: string;
  /** 币种 */
  currency: 'CNY' | 'HKD' | 'USD' | 'USDT';
  /** 充值金额 */
  amount: number;
  /** 手续费 */
  fee: number;
  /** 充值方式：银行通道 / 链上网络 */
  method: 'bank' | 'usdt';
  /** 充值网络（USDT 时有值） */
  network?: 'TRC20' | 'ERC20';
  /** 状态 */
  status: DepositStatus;
  /** 提交时间 */
  createdAt: number;
  /** 到账时间（已到账时才有值） */
  arrivedAt?: number;
}

/**
 * 交易权限状态 —— 对应原型 `20261106.html` L2393 的 `PERMS()`
 *
 * - `none`      未开通
 * - `applying` 审核中（已提交申请）
 * - `on`        已开通
 *
 * ⚠️ 用户需求（本轮）：开户只开**一个市场**，该市场开户即默认开通（`'on'`），
 *    其他市场需按门槛申请 ⇒ **三个市场都要存状态**（含 A股）。
 */
export type TradePermStatus = 'none' | 'applying' | 'on';

/** 交易权限状态表（A股 / 港股 / 美股） */
export type TradePermMap = Record<'CN' | 'HK' | 'US', TradePermStatus>;

export interface AccountState {
  /** 是否已开户 */
  opened: boolean;
  /**
   * 开户类型（开户市场）—— ⚠️ 用户需求：**只有单一市场**，
   *   「综合账户」已删除（`comprehensive` 不再可选）。
   */
  accountType?: 'cn' | 'hk' | 'us';
  /** 账户号 */
  accountNo?: string;
  /** 开户进度 0-4 */
  openStep?: number;
  /**
   * ⚠️ 用户需求 1：是否已设置**资金密码**。
   *
   * ⚠️ **2026-11-14 P0 安全修复** —— 原字段 `fundPassword` 存的是**明文 6 位密码**，
   *   且在 `partialize` 里被完整写进 `AsyncStorage`
   *   ⇒ 任何能读 App 沙箱的工具 / 备份 / root 设备可直接拿到**提现密码**。
   *
   * ⇒ 现在**只保留布尔标志** `hasFundPassword`；
   *   真正的密码永远只存在于：
   *     ① 用户本次输入的内存变量；
   *     ② 后端（`POST /account/fund-password/verify` 校验）。
   */
  hasFundPassword?: boolean;
  /** 实名信息 */
  realName?: string;
  idCard?: string;
  /** 已上传的证件面：人像面 / 国徽面 */
  idFront?: boolean;
  idBack?: boolean;
  /**
   * ⚠️ 用户需求 10：人脸识别功能已删除 —— 该字段不再使用（保留仅为兼容旧存档）。
   */
  facePassed?: boolean;
  /** 绑卡信息 */
  bankName?: string;
  bankBranch?: string;
  bankCard?: string;
  /**
   * ⚠️ **2026-11-14** —— **是否已提交实名认证**（后端 `identitySubmitted`）。
   *
   * ⚠️ 后端 `open_step` 在**实名审核通过前一直是 0**
   *   （只有 `SmrzAuditService::recalcStep()` 通过后才推进）
   *   ⇒ 前端必须单独记住这个标志，否则用户会被反复要求重新实名。
   */
  identitySubmitted?: boolean;
  /**
   * ⚠️ **2026-11-14** —— 实名审核状态（后端 `auditStatus`）。
   *
   * - `none`     未提交
   * - `pending`  审核中（**不能重复提交**，后端返 `40302`）
   * - `approved` 已通过
   * - `rejected` 已驳回（可重新提交）
   */
  auditStatus?: 'none' | 'pending' | 'approved' | 'rejected' | (string & {});
  /** ⚠️ **2026-11-14** —— 审核驳回原因（后端 `auditRemark`） */
  auditRemark?: string;
  /** 风险测评答案 */
  riskAnswers?: (string | null)[];
  /** 银行卡列表 */
  cards?: BankCardItem[];
  /** USDT 地址列表 */
  usdtAddrs?: UsdtAddrItem[];
  /**
   * ⚠️ 交易权限状态（A股 / 港股 / 美股）
   *
   * ⚠️ 用户需求（本轮）：
   *   - 开户只开**一个市场**，该市场开户即默认 `'on'`；
   *   - 其他市场按门槛申请（见 `src/utils/tradePerm.ts` 的 `PERM_NEED`）。
   */
  tradePerms?: TradePermMap;
}

/** 银行卡 */
export interface BankCardItem {
  id: string;
  /** 持卡人 */
  holder: string;
  /** 开户银行 */
  bank: string;
  /** 开户支行 */
  branch: string;
  /** 银行卡号（已格式化） */
  cardNo: string;
  /** 是否默认卡 */
  isDefault?: boolean;
}

/** USDT 地址 */
export interface UsdtAddrItem {
  id: string;
  /** 网络 */
  net: 'TRC20' | 'ERC20';
  /** 地址 */
  addr: string;
  /** 备注 */
  remark?: string;
  isDefault?: boolean;
}

/** 开户步骤定义 */
export const OPEN_STEPS = [
  { key: 'identity', label: '实名认证' },
  { key: 'bank', label: '银行卡绑定' },
  { key: 'risk', label: '风险测评' },
  { key: 'done', label: '完成' },
] as const;

export type OpenStepKey = (typeof OPEN_STEPS)[number]['key'];

export interface OrderItem {
  id: string;
  code: string;
  name: string;
  market: MarketKey;
  side: 'buy' | 'sell';
  type: 'limit' | 'market';
  price: number;
  qty: number;
  amount: number;
  status: 'reviewing' | 'pending' | 'filled' | 'cancelled';
  createdAt: number;
}

/**
 * 默认演示银行卡
 *
 * ⚠️ 用户需求 7：**不再默认填写「张三」** —— 持卡人一律留空，由用户自己输入。
 *    （该常量目前无引用，`AccountCenterScreen` 用空数组兜底。）
 */
export const DEFAULT_CARDS: BankCardItem[] = [];

/** 默认演示 USDT 地址 */
export const DEFAULT_ADDRS: UsdtAddrItem[] = [];

/**
 * 默认订单列表 —— 用户需求 6：「我的订单」与资产页「当日订单」需要 mock 数据。
 *
 * ⚠️ 仅在 mock 开启时返回 mock 订单；审计模式（`?audit=1`）返回空数组，
 *    保持与原型 1:1（原型 `S.orders` 初始为空）。
 */
export function defaultOrders(): OrderItem[] {
  /** ⚠️ **纯后端** —— 订单只来自 `GET /trade/orders`，不预置任何演示订单 */
  return [];
}

/**
 * 默认提现订单列表 —— 用户需求 4
 *
 * 三个状态：已取消 / 待审核 / 已到账
 */
export function defaultWithdrawOrders(): WithdrawOrderItem[] {
  /** ⚠️ **纯后端** —— 提现单只来自 `GET /fund/withdrawals` */
  return [];
}

/**
 * 默认充值订单列表 —— 用户需求 1
 *
 * 两个状态：**审核中 / 已到账**
 */
export function defaultDepositOrders(): DepositOrderItem[] {
  /** ⚠️ **纯后端** —— 充值单只来自 `GET /fund/deposits` */
  return [];
}

export interface AppMessage {
  id: string;
  /** 分类：trade / system / activity */
  cat: 'trade' | 'system' | 'activity';
  title: string;
  body: string;
  ts: number;
  /** 已读标记 */
  read?: boolean;
}
/**
 * 消息中心默认消息 —— 对应原型 `index.html` L1903 的 `MSG0`
 *
 * 原型消息时间用相对偏移量（`Date.now()-36e5` 等），保证打开时显示
 * 「刚刚 / 1 小时前 / 昨天」这类合理时间戳。
 */
export function defaultMessages(): AppMessage[] {
  /** ⚠️ **纯后端** —— 消息只来自 `GET /user/messages` */
  return [];
}

export interface AppState {
  user: UserState;
  account: AccountState;
  /** 自选股代码列表 */
  watchlist: string[];
  /** 订单列表 */
  orders: OrderItem[];
  /** 提现订单列表（用户需求 4） */
  withdrawOrders: WithdrawOrderItem[];
  /** 充值订单列表（用户需求 1） */
  depositOrders: DepositOrderItem[];
  /** 消息中心 */
  messages: AppMessage[];
  /** 已读消息 id 列表 */
  readMsgs: string[];
  /**
   * ⚠️ **2026-11-14 内测反馈 #1** —— 后端权威未读数。
   *
   * 后端 `GET /user/messages` 响应里带 `unreadCount`（见
   * `docs/后端接口需求文档.md` 6.9）⇒ 角标**直接用它**，
   * 不再由前端自己数（前端数会因为本地 `readMsgs` 与后端 `read` 不同步而算错）。
   *
   * ⚠️ `null` = **尚未拉取过** ⇒ 角标此时不显示（诚实空状态）。
   */
  unreadCount: number | null;
  /**
   * ⚠️ **2026-11-14 P2-1 新增** —— 各币种的**当日成交费用**。
   *
   * 原型 `feeToday(cur)`：
   *   `feeRecs(cur).filter(r=>同一天).reduce((a,r)=>a+r.f.total,0)`
   * ⇒ 资产卡右下角「费用明细 ›」显示的就是这个值。
   *
   * ⚠️ 之前 RN 的 `balances[].fee` **写死 0** ⇒ 入口数字永远 `0.00`，
   *   点进详情页却有一堆记录 ⇒ **入口与详情对不上**。
   *
   * ⚠️ `null` = **尚未拉取过** ⇒ 显示 `--`（诚实空状态），而不是假的 `0.00`。
   */
  todayFees: Record<'CNY' | 'HKD' | 'USD', number | null>;
  /** 当前主 Tab */
  tab: 'market' | 'watch' | 'open' | 'news' | 'me';
  /**
   * ⚠️ **2026-11-19** —— **访问过的主 Tab 集合**（懒挂载用）。
   *
   * ## 为什么需要
   *
   * 一级 Tab 页改为**常驻挂载**（不卸载）⇒ 切回市场页不再重新加载。
   * 但若 5 个页面**同时挂载**，启动时就会发 5 套请求 ⇒ 首屏变慢。
   *
   * ⇒ 折中：**懒挂载** —— 只有访问过的 Tab 才挂载；
   *    访问过的**永不卸载** ⇒ 切回来不重新加载。
   *
   * ⚠️ 由 `setTab` 维护（**不在 effect 里 setState**，避免级联渲染）。
   */
  visitedTabs: ('market' | 'watch' | 'open' | 'news' | 'me')[];
  /** 渠道管理：每个 Tab 隐藏的频道 */
  hiddenChannels: Record<string, string[]>;
  /** 渠道管理：每个 Tab 的频道顺序（对应原型 `chUp` 上移） */
  channelOrder: Record<string, string[]>;

  /**
   * ⚠️ **后端接入** —— 设置某个 Tab 的频道顺序。
   *
   * 供「频道管理」页在远端拉取 / 用户上移后回写本地。
   */
  setChannelOrder: (scope: string, order: string[]) => void;

  setUser: (patch: Partial<UserState>) => void;
  setAccount: (patch: Partial<AccountState>) => void;
  /** 设置交易权限状态（A股 / 港股 / 美股） */
  setTradePerm: (market: 'CN' | 'HK' | 'US', status: TradePermStatus) => void;
  /**
   * ⚠️ 开户完成 —— 写入开户市场，并将其交易权限置为**已开通**。
   *
   * 用户需求：开户只开一个市场，**开户即默认可进行该市场交易**。
   */
  completeOpenAccount: (patch: {
    accountType: 'cn' | 'hk' | 'us';
    accountNo: string;
    riskAnswers: (string | null)[];
    /** ⚠️ **2026-11-14 P0** —— 资金密码**不再落本地**，只记「已设置」标志 */
    hasFundPassword?: boolean;
  }) => void;
  toggleWatch: (code: string) => boolean;
  /** 直接覆盖自选列表（如置顶排序） */
  setWatchlist: (codes: string[]) => void;
  isWatched: (code: string) => boolean;
  /**
   * ⭐⭐ **2026-11-18** —— 新增一条**后端返回的**订单。
   *
   * ⚠️ `id` / `status` / `createdAt` **都来自后端**（`POST /trade/orders` 的响应）
   *    ⇒ 前端不再自己造 id、不再自己推进状态。
   *
   * - `status: 'reviewing'` ⇒ 等待后台审核 ⇒ 前端显示「待成交」；
   * - 后台审核通过 ⇒ 后端 `status` 变 `filled` ⇒ 推送触发重拉 ⇒ 显示「已成交」。
   */
  addOrder: (order: OrderItem) => OrderItem;
  /**
   * ⚠️ **后端接入** —— 直接覆盖订单列表（来自 `GET /trade/orders`）。
   */
  setOrders: (orders: OrderItem[]) => void;
  /** 推进订单状态（待审核 → 待成交 → 已成交） */
  advanceOrder: (id: string) => void;
  cancelOrder: (id: string) => void;
  /**
   * ⭐⭐ **2026-11-18** —— 新增一条**后端返回的**提现订单。
   *
   * ⚠️ `id` / `status` / `createdAt` **都来自后端**（`POST /fund/withdrawals` 的响应）
   *    ⇒ 前端不再自己造 id、不再自己假推到「已到账」。
   */
  addWithdrawOrder: (order: WithdrawOrderItem) => WithdrawOrderItem;
  /**
   * ⚠️ **后端接入** —— 直接覆盖提现订单列表（来自 `GET /fund/withdrawals`）。
   */
  setWithdrawOrders: (orders: WithdrawOrderItem[]) => void;
  /**
   * ⚠️ **后端接入** —— 直接覆盖充值订单列表（来自 `GET /fund/deposits`）。
   */
  setDepositOrders: (orders: DepositOrderItem[]) => void;
  /** 推进提现订单状态（待审核 → 已到账） */
  advanceWithdrawOrder: (id: string) => void;
  /** 取消提现订单 */
  cancelWithdrawOrder: (id: string) => void;
  /**
   * ⭐⭐ **2026-11-18** —— 新增一条**后端返回的**充值订单。
   *
   * ⚠️ `id` / `status` / `createdAt` **都来自后端**（`POST /fund/deposits` 的响应）
   *    ⇒ 前端不再自己造 id、不再自己假推到「已到账」。
   */
  addDepositOrder: (order: DepositOrderItem) => DepositOrderItem;
  /** 推进充值订单状态（审核中 → 已到账） */
  advanceDepositOrder: (id: string) => void;
  /** 推送一条消息 */
  pushMessage: (msg: Omit<AppMessage, 'id' | 'ts'>) => void;
  /** ⚠️ **后端接入** —— 用远端消息覆盖本地消息列表 */
  setMessages: (msgs: AppMessage[]) => void;
  /**
   * ⚠️ **2026-11-14** —— 写入后端权威未读数（`GET /user/messages` 的 `unreadCount`）。
   */
  setUnreadCount: (n: number | null) => void;
  /**
   * ⚠️ **2026-11-14 P2-1** —— 写入各币种的当日成交费用（`GET /fund/fees`）。
   */
  setTodayFees: (fees: Record<'CNY' | 'HKD' | 'USD', number | null>) => void;
  /** 标记消息已读 */
  readMessage: (id: string) => void;
  /** 全部已读 */
  readAllMessages: () => void;
  setTab: (tab: AppState['tab']) => void;
  toggleChannel: (scope: string, channel: string) => void;
  /** 频道上移（对应原型 `chUp`） */
  moveChannelUp: (scope: string, index: number) => void;
  resetOpenAccount: () => void;
  logout: () => void;
  /** 添加银行卡 */
  addCard: (card: Omit<BankCardItem, 'id'>) => void;
  /** 删除银行卡 */
  removeCard: (id: string) => void;
  /** 设为默认银行卡 */
  setDefaultCard: (id: string) => void;
  /** 添加 USDT 地址 */
  addUsdtAddr: (addr: Omit<UsdtAddrItem, 'id'>) => void;
  /** 删除 USDT 地址 */
  removeUsdtAddr: (id: string) => void;
  /** 设为默认 USDT 地址（按网络） */
  setDefaultUsdtAddr: (id: string) => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      user: { logged: false, phone: '', email: '', org: '' },
      account: {
        opened: false,
        openStep: 0,
        /**
         * ⚠️ 原型 `acCards()` / `acAddrs()` **默认为空数组**
         *    （只有完成绑卡 / 添加地址后才有内容）。
         *    故这里不能用预置演示卡 —— 否则「资金提取」页会显示
         *    银行名 / 卡号，而原型显示的是 `—` / `本人`。
         */
        cards: [],
        usdtAddrs: [],
      },
      watchlist: [],
      orders: defaultOrders(),
      withdrawOrders: defaultWithdrawOrders(),
      /** ⚠️ 用户需求 1：充值订单 */
      depositOrders: defaultDepositOrders(),
      messages: defaultMessages(),
      readMsgs: [],
      /** ⚠️ 2026-11-14：null = 尚未拉取过（角标不显示） */
      unreadCount: null,
      /** ⚠️ 2026-11-14 P2-1：null = 尚未拉取过（显示 `--`） */
      todayFees: { CNY: null, HKD: null, USD: null },
      tab: 'market',
      /** ⚠️ **2026-11-19** —— 启动时只挂载「市场」页（首屏请求量不变） */
      visitedTabs: ['market'],
      hiddenChannels: {},
      channelOrder: {},

      setUser: (patch) => set((s) => ({ user: { ...s.user, ...patch } })),

      setAccount: (patch) => set((s) => ({ account: { ...s.account, ...patch } })),

      /**
       * 设置交易权限状态 —— 对应原型 `permApply` / `permCancel`
       */
      setTradePerm: (market, status) =>
        set((s) => ({
          account: {
            ...s.account,
            tradePerms: {
              CN: s.account.tradePerms?.CN ?? 'none',
              HK: s.account.tradePerms?.HK ?? 'none',
              US: s.account.tradePerms?.US ?? 'none',
              [market]: status,
            },
          },
        })),

      /**
       * ⚠️ 开户完成 —— 用户需求：
       *   **开户只开一个市场，且开户即默认可进行该市场交易。**
       *
       * ⇒ 写入 `accountType` / `accountNo` 等字段，
       *   并把该市场的 `tradePerms` 置为 `'on'`，其余市场保持 `'none'`。
       */
      completeOpenAccount: ({ accountType, accountNo, riskAnswers, hasFundPassword }) =>
        set((s) => {
          const mkt: 'CN' | 'HK' | 'US' =
            accountType === 'hk' ? 'HK' : accountType === 'us' ? 'US' : 'CN';
          return {
            account: {
              ...s.account,
              opened: true,
              openStep: 3,
              accountType,
              accountNo,
              riskAnswers,
              /**
               * ⚠️ **2026-11-14 P0** —— **不写入明文资金密码**，
               *   只写「已设置」标志。
               */
              hasFundPassword: hasFundPassword ?? s.account.hasFundPassword,
              tradePerms: {
                CN: mkt === 'CN' ? 'on' : 'none',
                HK: mkt === 'HK' ? 'on' : 'none',
                US: mkt === 'US' ? 'on' : 'none',
              },
            },
          };
        }),

      /** 重置开户流程（重新开户） */
      resetOpenAccount: () =>
        set((s) => ({
          account: { ...s.account, opened: false, openStep: 0 },
        })),

      toggleWatch: (code) => {
        const list = get().watchlist;
        const exists = list.includes(code);
        set({ watchlist: exists ? list.filter((c) => c !== code) : [...list, code] });
        return !exists;
      },

      isWatched: (code) => get().watchlist.includes(code),
      /** 直接覆盖自选列表 */
      setWatchlist: (codes) => set({ watchlist: codes }),
      /** ⚠️ **后端接入** —— 直接覆盖订单列表 */
      setOrders: (orders) => set({ orders }),
      /** ⚠️ **后端接入** —— 直接覆盖提现订单列表 */
      setWithdrawOrders: (orders) => set({ withdrawOrders: orders }),
      /** ⚠️ **后端接入** —— 直接覆盖充值订单列表 */
      setDepositOrders: (orders) => set({ depositOrders: orders }),
      addOrder: (order) => {
        /**
         * ⭐⭐ **2026-11-18** —— **不再前端假推进订单状态**。
         *
         * ## 原来的问题
         *
         * 委托单下单后，前端用两个 `setTimeout` **自己模拟**整个审核 + 撮合流程：
         *
         * ```text
         * status: 'reviewing'
         *   ↓ 2500ms（前端自己）        → 'pending'
         *   ↓ 随机 3~10s（前端自己）    → 'filled'
         * ```
         *
         * ⇒ ① **完全不等后台审核** —— 涨停单买完 2.5 秒后前端就当它审核通过；
         * ⇒ ② 前端自己标「已成交」，**与后台状态脱节**；
         * ⇒ ③ 造的是**本地 id**（`O${Date.now()}xxx`），不是后端 id
         *    ⇒ 撤单拿错 id 调后端 ⇒ 撤单失败。
         *
         * ## 现在
         *
         * **状态一律以后端为准**：
         * - 后端返回 `status: 'reviewing'`（涨停待审核）⇒ 保持 `reviewing`
         *   ⇒ 前端显示「待成交」（`MyOrdersScreen` 的 `statusText`）；
         * - 后台审核通过 ⇒ 后端 `status` 变 `filled`
         *   ⇒ Socket 推送触发重拉 `GET /trade/orders` ⇒ 显示「已成交」；
         * - 后台驳回 ⇒ 后端 `status` 变 `cancelled` ⇒ 显示「已撤单」。
         *
         * ⚠️ 审核成交**前不会出现在持仓列表** —— 持仓只来自
         *    `GET /fund/positions`（后端权威），前端从不自己加持仓。
         */
        const item: OrderItem = {
          ...order,
          /** ⚠️ 用后端返回的真实 id（撤单要拿它调后端） */
          id: order.id,
          /** ⚠️ 用后端返回的真实状态（`reviewing` = 等待后台审核） */
          status: order.status,
          /** ⚠️ 用后端返回的真实创建时间（不用 `Date.now()` 兜底） */
          createdAt: order.createdAt ?? 0,
        };
        set((s) => ({ orders: [item, ...s.orders] }));
        return item;
      },

      cancelOrder: (id) =>
        set((s) => ({
          orders: s.orders.map((o) => (o.id === id ? { ...o, status: 'cancelled' } : o)),
        })),

      /**
       * 推进订单状态：待审核 → 待成交 → 已成交
       *
       * ⚠️ **2026-11-18** —— **下单流程已不再使用**（前端不再假推进状态）。
       *    订单状态一律以后端 `GET /trade/orders` 为准。
       */
      advanceOrder: (id) =>
        set((s) => ({
          orders: s.orders.map((o) => {
            if (o.id !== id) return o;
            if (o.status === 'reviewing') return { ...o, status: 'pending' as const };
            if (o.status === 'pending') return { ...o, status: 'filled' as const };
            return o;
          }),
        })),

      /**
       * 新增提现订单 —— 用户需求 4
       *
       * ⭐⭐ **2026-11-18** —— **不再前端假到账**。
       *
       * ## 原来的问题
       *
       * 提交成功后前端用 `setTimeout(5000)` **自己**把提现单从「待审核」
       * 推到「已到账」，还发一条假的「提现到账」站内信。
       *
       * ⇒ ① **完全不等后台审核** —— 用户看到「已到账」，但钱可能还没到；
       * ⇒ ② 提现是**资金类**操作，显示假状态的风险最高；
       * ⇒ ③ 造的是**本地 id**（`W${Date.now()}xxx`），不是后端 id
       *    ⇒ 撤销提现拿错 id 调后端 ⇒ 撤销失败。
       *
       * ## 现在
       *
       * **状态一律以后端为准**：
       * - 后端返回 `status: 'reviewing'` ⇒ 保持「待审核」；
       * - 后台审核通过 ⇒ 后端 `status` 变 `arrived` ⇒ 刷新后显示「已到账」；
       * - 后台驳回 / 用户撤销 ⇒ 后端 `status` 变 `cancelled` ⇒ 显示「已取消」。
       */
      addWithdrawOrder: (order) => {
        const item: WithdrawOrderItem = {
          ...order,
          /** ⚠️ 用后端返回的真实 id（撤销要拿它调后端） */
          id: order.id,
          /** ⚠️ 用后端返回的真实状态 */
          status: order.status,
          createdAt: order.createdAt ?? 0,
        };
        set((s) => ({ withdrawOrders: [item, ...s.withdrawOrders] }));
        return item;
      },

      /**
       * 推进提现订单状态：待审核 → 已到账（并写入到账时间）
       *
       * ⚠️ **2026-11-18** —— **提交流程已不再使用**（前端不再假推进状态）。
       *    提现单状态一律以后端 `GET /fund/withdrawals` 为准。
       */
      advanceWithdrawOrder: (id) =>
        set((s) => ({
          withdrawOrders: s.withdrawOrders.map((o) =>
            o.id === id && o.status === 'reviewing'
              ? { ...o, status: 'arrived' as const, arrivedAt: Date.now() }
              : o,
          ),
        })),

      /** 取消提现订单（仅待审核可取消） */
      cancelWithdrawOrder: (id) =>
        set((s) => ({
          withdrawOrders: s.withdrawOrders.map((o) =>
            o.id === id && o.status === 'reviewing'
              ? { ...o, status: 'cancelled' as const }
              : o,
          ),
        })),

      /**
       * 新增充值订单 —— 用户需求 1
       *
       * ⭐⭐ **2026-11-18** —— **不再前端假到账**（同 `addWithdrawOrder`）。
       *
       * 后端返回 `status: 'reviewing'` ⇒ 保持「审核中」；
       * 后台审核通过 ⇒ 后端 `status` 变 `arrived` ⇒ 刷新后显示「已到账」。
       */
      addDepositOrder: (order) => {
        const item: DepositOrderItem = {
          ...order,
          /** ⚠️ 用后端返回的真实 id */
          id: order.id,
          /** ⚠️ 用后端返回的真实状态 */
          status: order.status,
          createdAt: order.createdAt ?? 0,
        };
        set((s) => ({ depositOrders: [item, ...s.depositOrders] }));
        return item;
      },

      /**
       * 推进充值订单状态：审核中 → 已到账（并写入到账时间）
       *
       * ⚠️ **2026-11-18** —— **提交流程已不再使用**（前端不再假推进状态）。
       */
      advanceDepositOrder: (id) =>
        set((s) => ({
          depositOrders: s.depositOrders.map((o) =>
            o.id === id && o.status === 'reviewing'
              ? { ...o, status: 'arrived' as const, arrivedAt: Date.now() }
              : o,
          ),
        })),

      pushMessage: (msg) =>
        set((s) => ({
          messages: [
            {
              ...msg,
              id: `M${Date.now()}${Math.floor(Math.random() * 1000)}`,
              ts: Date.now(),
            },
            ...s.messages,
          ],
        })),

      /**
       * 标记单条已读。
       *
       * ⚠️ **2026-11-14** —— 同时：
       *   - 把该条消息的 `read` 置 true（列表小红点立即消失）
       *   - 递减后端未读数（角标立即减 1）
       */
      readMessage: (id) =>
        set((s) => {
          const target = s.messages.find((m) => m.id === id);
          /** 已经是已读 ⇒ 不重复递减 */
          if (target?.read) return s;
          return {
            readMsgs: s.readMsgs.includes(id) ? s.readMsgs : [...s.readMsgs, id],
            messages: s.messages.map((m) => (m.id === id ? { ...m, read: true } : m)),
            unreadCount:
              typeof s.unreadCount === 'number' ? Math.max(0, s.unreadCount - 1) : s.unreadCount,
          };
        }),

      /**
       * ⚠️ **后端接入** —— 用远端消息覆盖本地列表。
       *
       * ⚠️ **2026-11-14 内测反馈 #1（数字与内容对不上）** ——
       *   之前只保留本地 `readMsgs`（后端 `read` 字段被忽略），
       *   ⇒ 前端判定的「未读」与后端不一致 ⇒ 角标数字与消息列表对不上。
       *
       * ⇒ 现在：**以���端 `read` 为准**，同时把后端已读的消息同步进 `readMsgs`
       *   （本地已读但后端说未读的，仍按后端算 —— 后端才是权威）。
       */
      setMessages: (msgs) =>
        set((s) => ({
          messages: msgs.map((m) => ({
            ...m,
            read: m.read === true,
          })),
          /** 后端已读 ⇒ 同步进本地已读表 */
          readMsgs: Array.from(
            new Set([...s.readMsgs.filter((id) => !msgs.some((m) => m.id === id)), ...msgs.filter((m) => m.read).map((m) => m.id)]),
          ),
        })),

      /**
       * ⚠️ **2026-11-14** —— 写入后端权威未读数。
       */
      setUnreadCount: (n) => set({ unreadCount: n }),

      /**
       * ⚠️ **2026-11-14 P2-1** —— 写入各币种的当日成交费用。
       */
      setTodayFees: (fees) => set({ todayFees: fees }),

      readAllMessages: () =>
        set((s) => ({
          readMsgs: s.messages.map((m) => m.id),
          /** ⚠️ 2026-11-14：全部标记已读 */
          messages: s.messages.map((m) => ({ ...m, read: true })),
          /** 全部已读 ⇒ 后端未读数归零 */
          unreadCount: 0,
        })),

      /**
       * ⚠️ **2026-11-19** —— 切 Tab 时**记录已访问**（懒挂载用）。
       *
       * 访问过的 Tab **永不卸载** ⇒ 切回来时直接显示已有内容，不重新加载。
       */
      setTab: (tab) =>
        set((s) =>
          s.visitedTabs.includes(tab)
            ? { tab }
            : { tab, visitedTabs: [...s.visitedTabs, tab] },
        ),

      toggleChannel: (scope, channel) =>
        set((s) => {
          const current = s.hiddenChannels[scope] ?? [];
          const next = current.includes(channel)
            ? current.filter((c) => c !== channel)
            : [...current, channel];
          return { hiddenChannels: { ...s.hiddenChannels, [scope]: next } };
        }),

      /** 频道上移：与前一个交换位置 */
      moveChannelUp: (scope, index) =>
        set((s) => {
          const list = s.channelOrder[scope];
          if (!list || index <= 0 || index >= list.length) return {};
          const next = [...list];
          [next[index - 1], next[index]] = [next[index], next[index - 1]];
          return { channelOrder: { ...s.channelOrder, [scope]: next } };
        }),

      /**
       * ⚠️ **后端接入** —— 设置频道顺序（远端拉取 / 上移后回写）。
       */
      setChannelOrder: (scope, order) =>
        set((s) => ({ channelOrder: { ...s.channelOrder, [scope]: order } })),

      /**
       * 退出登录 —— ⚠️ 用户需求：
       *   **开户绑定账户**，退出登录后自然回到「未开户」状态。
       * ⇒ 同时清空交易权限（权限也绑定账户）。
       *
       * ⚠️ **2026-11-14 内测反馈 #1（没有信息却显示数字）** ——
       *   之前**不清空消息** ⇒ 退出登录后角标仍显示上一账号的未读数。
       * ⇒ 现在一并清空 `messages` / `readMsgs` / `unreadCount`。
       */
      logout: () =>
        set((s) => {
          /**
           * ⚠️ **2026-11-17** —— 持仓 / 钱包是模块级内存（remoteCache），
           *   A 退出、B 登录后内存里还是 A 的数 ⇒ 退出时清掉。
           */
          clearRemoteFunds();
          return {
            user: { logged: false, phone: '', email: '', org: '' },
          account: {
            ...s.account,
            opened: false,
            openStep: 0,
            accountType: undefined,
            accountNo: undefined,
            tradePerms: { CN: 'none', HK: 'none', US: 'none' },
            /**
             * ⚠️ **2026-11-14 P0** —— 退出登录必须**清空身份与资金敏感信息**，
             *   否则 A 用户退出、B 用户登录会看到 A 的实名 / 绑卡 / 实名审核态。
             */
            realName: undefined,
            idCard: undefined,
            idFront: undefined,
            idBack: undefined,
            identitySubmitted: undefined,
            auditStatus: undefined,
            auditRemark: undefined,
            riskAnswers: undefined,
            bankName: undefined,
            bankBranch: undefined,
            bankCard: undefined,
            cards: [],
            usdtAddrs: [],
            hasFundPassword: undefined,
          },
          /** ⚠️ 消息与账号绑定 ⇒ 退出即清空 */
          messages: [],
          readMsgs: [],
          unreadCount: null,
          /** ⚠️ P2-1：费用与账号绑定 ⇒ 退出即清空 */
          todayFees: { CNY: null, HKD: null, USD: null },
          /**
           * ⚠️ **2026-11-14 P2-5 修复** —— 订单必须清空。
           *
           * 之前只清了 `messages` / `readMsgs` / `unreadCount`
           *   ⇒ `orders` / `withdrawOrders` / `depositOrders`
           *     **仍是上一账号的数据**
           *   ⇒ 换账号登录后，上一账号的订单会**短暂显示**
           *     （新请求返回前的那几百毫秒）⇒ **越权看到别人的委托**。
           *
           * ⇒ 这些数据全部与账号绑定，退出即清空。
           *
           * ⭐ **2026-11-16：自选**改**纯本地存储**（后端确认「自选不需要接口」）
           *   ⇒ 自选属于**设备级**数据，**退出登录不清空**（保留用户的自选习惯）。
           */
          orders: [],
          withdrawOrders: [],
          depositOrders: [],
          };
        }),

      addCard: (card) =>
        set((s) => {
          const cards = s.account.cards ?? [];
          return {
            account: {
              ...s.account,
              cards: [
                ...cards.map((c) => (c.isDefault ? { ...c, isDefault: false } : c)),
                { ...card, id: `C${Date.now()}` },
              ],
            },
          };
        }),

      removeCard: (id) =>
        set((s) => ({
          account: {
            ...s.account,
            cards: (s.account.cards ?? []).filter((c) => c.id !== id),
          },
        })),

      setDefaultCard: (id) =>
        set((s) => ({
          account: {
            ...s.account,
            cards: (s.account.cards ?? []).map((c) => ({ ...c, isDefault: c.id === id })),
          },
        })),

      addUsdtAddr: (addr) =>
        set((s) => {
          const list = s.account.usdtAddrs ?? [];
          return {
            account: {
              ...s.account,
              usdtAddrs: [
                ...list.map((a) => (a.net === addr.net ? { ...a, isDefault: false } : a)),
                { ...addr, id: `A${Date.now()}` },
              ],
            },
          };
        }),

      removeUsdtAddr: (id) =>
        set((s) => ({
          account: {
            ...s.account,
            usdtAddrs: (s.account.usdtAddrs ?? []).filter((a) => a.id !== id),
          },
        })),

      setDefaultUsdtAddr: (id) =>
        set((s) => {
          const list = s.account.usdtAddrs ?? [];
          const target = list.find((a) => a.id === id);
          return {
            account: {
              ...s.account,
              usdtAddrs: list.map((a) => ({
                ...a,
                isDefault: target ? a.net === target.net && a.id === id : false,
              })),
            },
          };
        }),
    }),
    {
      name: 'hst.app',
      storage: createJSONStorage(() => AsyncStorage),
      /**
       * ⚠️ 用户需求 6：老用户（已持久化过）本地存的是**空订单数组**，
       *    重新加载后不会拿到 mock 数据 ⇒ 这里在 `merge` 时补齐。
       *
       * ⚠️ 用户需求 9：老用户已绑卡但 `account.cards` 为空
       *    （老版本只写 `bankCard / bankName / bankBranch`）
       *    ⇒ 这里把开户绑定的卡补进 `cards`，「资金提取」不再显示「暂无银行卡」。
       */
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<AppState>;
        const merged = { ...current, ...p } as AppState;
        /**
         * ⚠️ **2026-11-17** —— 订单**不再持久化、不再补齐**。
         *
         * 根因：`orders` 落盘后，换号/后端清空后本地老单（如苏美达）仍显示，
         * 「我的订单」有数但后端 `total:0` ⇒ 以后端为准，本地一律清空。
         * （`partialize` 已剔除这三个字段；这里清掉老版本残留的落盘数据。）
         */
        merged.orders = [];
        merged.withdrawOrders = [];
        merged.depositOrders = [];
        const acc = merged.account;
        if (acc && (acc.cards?.length ?? 0) === 0 && acc.bankCard) {
          merged.account = {
            ...acc,
            cards: [
              {
                id: 'C_ONBOARD',
                holder: acc.realName || '本人',
                bank: acc.bankName || '—',
                branch: acc.bankBranch || '',
                cardNo: acc.bankCard,
                isDefault: true,
              },
            ],
          };
        }
        /**
         * ⚠️ 用户需求（本轮）**开户只开一个市场** ——
         *    老存档里 `accountType` 可能是 `'comprehensive'`（综合账户），
         *    ⇒ 迁移为 `'cn'`（A股账户），并按「开户即默认开通」重置权限。
         */
        if (acc?.opened) {
          const legacy = acc as AccountState & { accountType?: string };
          const migratedType: AccountState['accountType'] =
            legacy.accountType === 'hk'
              ? 'hk'
              : legacy.accountType === 'us'
                ? 'us'
                : 'cn';
          const mkt: 'CN' | 'HK' | 'US' =
            migratedType === 'hk' ? 'HK' : migratedType === 'us' ? 'US' : 'CN';
          const hasLegacy =
            legacy.accountType !== migratedType || !acc.tradePerms?.CN;
          if (hasLegacy) {
            merged.account = {
              ...merged.account,
              accountType: migratedType,
              tradePerms: {
                CN: mkt === 'CN' ? 'on' : 'none',
                HK: mkt === 'HK' ? 'on' : 'none',
                US: mkt === 'US' ? 'on' : 'none',
              },
            };
          }
        }
        /**
         * ⚠️ **2026-11-14** —— **未开户**的老存档里 `accountType` 也可能是
         *    `'comprehensive'`（后端 `AccountOpen::of()` 建记录时的默认值），
         *    ⇒ 归一化为 `'cn'`，避免开户页「开户市场」下拉显示成 `comprehensive`。
         */
        if (!merged.account.opened && merged.account.accountType !== 'cn') {
          merged.account = {
            ...merged.account,
            accountType: 'cn',
          };
        }
        /**
         * ⚠️ **2026-11-14 P0 安全迁移** —— 老存档里 `account.fundPassword` 是
         *   **明文 6 位提现密码** ⇒ 读取时立即丢弃，并迁移成布尔标志。
         *   （后端 `GET /account/status` 的 `hasFundPassword` 才是权威来源。）
         *
         * ⚠️ 必须放在 merge **最后** —— 前面的分支都用旧 `acc` 覆盖过
         *   `merged.account`，提前处理会被覆盖掉。
         */
        const finalAcc = merged.account as AccountState & { fundPassword?: string };
        if (finalAcc.fundPassword) {
          merged.account = {
            ...finalAcc,
            hasFundPassword: finalAcc.hasFundPassword ?? !!finalAcc.fundPassword,
          };
          /** 删除明文字段（避免再次被 partialize 写回） */
          delete (merged.account as AccountState & { fundPassword?: string }).fundPassword;
        }
        return merged;
      },
      partialize: (s) => ({
        user: s.user,
        /**
         * ⚠️ **2026-11-14 P0 安全修复** —— `account` 落盘前**必须脱敏**。
         *
         * 原实现直接 `account: s.account` ⇒ 内存里若残留明文 `fundPassword`，
         * 会被原样写进 `AsyncStorage`（未加密沙箱）。
         *
         * ⇒ 这里显式剔除敏感字段，只保留**布尔标志**与业务字段。
         *   资金密码的真值永远由后端 `POST /account/fund-password/verify` 判定。
         */
        account: (() => {
          const a = s.account as AccountState & { fundPassword?: string };
          const { fundPassword: _secret, ...safe } = a;
          void _secret;
          return safe;
        })(),
        watchlist: s.watchlist,
        /**
         * ⚠️ **2026-11-17** —— 订单（交易/提现/充值）**不持久化**（同 `unreadCount`）。
         * 后端 `GET /trade/orders` 为空时前端必须显示空，不能残留上一账号/上次的老单。
         */
        messages: s.messages,
        readMsgs: s.readMsgs,
        /**
         * ⚠️ **2026-11-14** —— `unreadCount` **不持久化**。
         *   它必须每次从后端拉取（否则退出登录后残留旧账号的未读数）。
         */
        /**
         * ⚠️ **2026-11-14 P2-1** —— `todayFees` **不持久化**（同 `unreadCount`）。
         */
        hiddenChannels: s.hiddenChannels,
        channelOrder: s.channelOrder,
      }),
    },
  ),
);
