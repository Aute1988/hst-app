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
   * ⚠️ 用户需求 1：开户流程中设置的**资金密码**
   * —— 提现时校验；设置页可修改。
   */
  fundPassword?: string;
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
  /** 当前主 Tab */
  tab: 'market' | 'watch' | 'open' | 'news' | 'me';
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
    fundPassword: string;
  }) => void;
  toggleWatch: (code: string) => boolean;
  /** 直接覆盖自选列表（如置顶排序） */
  setWatchlist: (codes: string[]) => void;
  isWatched: (code: string) => boolean;
  addOrder: (order: Omit<OrderItem, 'id' | 'createdAt' | 'status'>) => OrderItem;
  /**
   * ⚠️ **后端接入** —— 直接覆盖订单列表（来自 `GET /trade/orders`）。
   */
  setOrders: (orders: OrderItem[]) => void;
  /** 推进订单状态（待审核 → 待成交 → 已成交） */
  advanceOrder: (id: string) => void;
  cancelOrder: (id: string) => void;
  /** 新增一条提现订单（用户需求 4） */
  addWithdrawOrder: (order: Omit<WithdrawOrderItem, 'id' | 'createdAt' | 'status'>) => WithdrawOrderItem;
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
  /** 新增一条充值订单（用户需求 1） */
  addDepositOrder: (order: Omit<DepositOrderItem, 'id' | 'createdAt' | 'status'>) => DepositOrderItem;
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
      tab: 'market',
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
      completeOpenAccount: ({ accountType, accountNo, riskAnswers, fundPassword }) =>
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
              fundPassword,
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
        const item: OrderItem = {
          ...order,
          id: `O${Date.now()}${Math.floor(Math.random() * 1000)}`,
          status: 'reviewing',
          createdAt: Date.now(),
        };
        set((s) => ({ orders: [item, ...s.orders] }));

        /**
         * 原型 `index.html` 的 `addOrder`：
         *   2.5s 后 待审核 → 已报（待成交），推送「委托审核通过」
         *   7.5s 后 已报 → 已成交，推送「委托成交通知」
         * 撤单后不再推进。
         */
        const sideText = item.side === 'buy' ? '买入' : '卖出';
        setTimeout(() => {
          const cur = get().orders.find((o) => o.id === item.id);
          if (!cur || cur.status !== 'reviewing') return;
          get().advanceOrder(item.id);
          get().pushMessage({
            cat: 'trade',
            title: '委托审核通过',
            body: `${sideText} ${item.name} ${item.qty} @ ${item.price} 已通过风控审核，已报送交易所`,
          });
        }, 2500);

        setTimeout(() => {
          const cur = get().orders.find((o) => o.id === item.id);
          if (!cur || cur.status !== 'pending') return;
          get().advanceOrder(item.id);
          get().pushMessage({
            cat: 'trade',
            title: '委托成交通知',
            body: `${sideText} ${item.name} ${item.qty} @ ${item.price} 已全部成交`,
          });
        }, 7500);

        return item;
      },

      cancelOrder: (id) =>
        set((s) => ({
          orders: s.orders.map((o) => (o.id === id ? { ...o, status: 'cancelled' } : o)),
        })),

      /** 推进订单状态：待审核 → 待成交 → 已成交 */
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
       * 新提交的提现单初始状态为 **待审核**；
       * 5 秒后自动推进为 **已到账**（演示用，与 `addOrder` 的推进节奏一致）。
       */
      addWithdrawOrder: (order) => {
        const item: WithdrawOrderItem = {
          ...order,
          id: `W${Date.now()}${Math.floor(Math.random() * 1000)}`,
          status: 'reviewing',
          createdAt: Date.now(),
        };
        set((s) => ({ withdrawOrders: [item, ...s.withdrawOrders] }));

        setTimeout(() => {
          const cur = get().withdrawOrders.find((o) => o.id === item.id);
          if (!cur || cur.status !== 'reviewing') return;
          get().advanceWithdrawOrder(item.id);
          get().pushMessage({
            cat: 'system',
            title: '提现到账',
            body: `提现 ${item.amount} ${item.currency} 已到账`,
          });
        }, 5000);

        return item;
      },

      /** 推进提现订单状态：待审核 → 已到账（并写入到账时间） */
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
       * 新提交的充值单初始状态为 **审核中**；
       * 5 秒后自动推进为 **已到账**（演示用，与提现单节奏一致）。
       */
      addDepositOrder: (order) => {
        const item: DepositOrderItem = {
          ...order,
          id: `D${Date.now()}${Math.floor(Math.random() * 1000)}`,
          status: 'reviewing',
          createdAt: Date.now(),
        };
        set((s) => ({ depositOrders: [item, ...s.depositOrders] }));

        setTimeout(() => {
          const cur = get().depositOrders.find((o) => o.id === item.id);
          if (!cur || cur.status !== 'reviewing') return;
          get().advanceDepositOrder(item.id);
          get().pushMessage({
            cat: 'system',
            title: '充值到账',
            body: `充值 ${item.amount} ${item.currency} 已到账`,
          });
        }, 5000);

        return item;
      },

      /** 推进充值订单状态：审核中 → 已到账（并写入到账时间） */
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

      readAllMessages: () =>
        set((s) => ({
          readMsgs: s.messages.map((m) => m.id),
          /** ⚠️ 2026-11-14：全部标记已读 */
          messages: s.messages.map((m) => ({ ...m, read: true })),
          /** 全部已读 ⇒ 后端未读数归零 */
          unreadCount: 0,
        })),

      setTab: (tab) => set({ tab }),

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
        set((s) => ({
          user: { logged: false, phone: '', email: '', org: '' },
          account: {
            ...s.account,
            opened: false,
            openStep: 0,
            accountType: undefined,
            accountNo: undefined,
            tradePerms: { CN: 'none', HK: 'none', US: 'none' },
          },
          /** ⚠️ 消息与账号绑定 ⇒ 退出即清空 */
          messages: [],
          readMsgs: [],
          unreadCount: null,
        })),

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
        if ((merged.orders?.length ?? 0) === 0) {
          merged.orders = defaultOrders();
        }
        /** 用户需求 4：老用户本地没有提现订单 ⇒ 补齐 mock */
        if ((merged.withdrawOrders?.length ?? 0) === 0) {
          merged.withdrawOrders = defaultWithdrawOrders();
        }
        /** ⚠️ 用户需求 1：老用户本地没有充值订单 ⇒ 补齐 mock */
        if ((merged.depositOrders?.length ?? 0) === 0) {
          merged.depositOrders = defaultDepositOrders();
        }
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
        return merged;
      },
      partialize: (s) => ({
        user: s.user,
        account: s.account,
        watchlist: s.watchlist,
        orders: s.orders,
        withdrawOrders: s.withdrawOrders,
        /** ⚠️ 用户需求 1：持久化充值订单 */
        depositOrders: s.depositOrders,
        messages: s.messages,
        readMsgs: s.readMsgs,
        /**
         * ⚠️ **2026-11-14** —— `unreadCount` **不持久化**。
         *   它必须每次从后端拉取（否则退出登录后残留旧账号的未读数）。
         */
        hiddenChannels: s.hiddenChannels,
        channelOrder: s.channelOrder,
      }),
    },
  ),
);
