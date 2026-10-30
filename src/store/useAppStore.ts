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
}

export interface AccountState {
  /** 是否已开户 */
  opened: boolean;
  /** 开户类型 */
  accountType?: 'comprehensive' | 'cn' | 'hk' | 'us';
  /** 账户号 */
  accountNo?: string;
  /** 开户进度 0-4 */
  openStep?: number;
}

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

export interface AppState {
  user: UserState;
  account: AccountState;
  /** 自选股代码列表 */
  watchlist: string[];
  /** 订单列表 */
  orders: OrderItem[];
  /** 当前主 Tab */
  tab: 'market' | 'watch' | 'open' | 'news' | 'me';
  /** 渠道管理：每个 Tab 隐藏的频道 */
  hiddenChannels: Record<string, string[]>;

  setUser: (patch: Partial<UserState>) => void;
  setAccount: (patch: Partial<AccountState>) => void;
  toggleWatch: (code: string) => boolean;
  isWatched: (code: string) => boolean;
  addOrder: (order: Omit<OrderItem, 'id' | 'createdAt' | 'status'>) => OrderItem;
  cancelOrder: (id: string) => void;
  setTab: (tab: AppState['tab']) => void;
  toggleChannel: (scope: string, channel: string) => void;
  logout: () => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      user: { logged: false, phone: '', email: '', org: '' },
      account: { opened: false, openStep: 0 },
      watchlist: [],
      orders: [],
      tab: 'market',
      hiddenChannels: {},

      setUser: (patch) => set((s) => ({ user: { ...s.user, ...patch } })),

      setAccount: (patch) => set((s) => ({ account: { ...s.account, ...patch } })),

      toggleWatch: (code) => {
        const list = get().watchlist;
        const exists = list.includes(code);
        set({ watchlist: exists ? list.filter((c) => c !== code) : [...list, code] });
        return !exists;
      },

      isWatched: (code) => get().watchlist.includes(code),

      addOrder: (order) => {
        const item: OrderItem = {
          ...order,
          id: `O${Date.now()}${Math.floor(Math.random() * 1000)}`,
          status: 'reviewing',
          createdAt: Date.now(),
        };
        set((s) => ({ orders: [item, ...s.orders] }));
        return item;
      },

      cancelOrder: (id) =>
        set((s) => ({
          orders: s.orders.map((o) => (o.id === id ? { ...o, status: 'cancelled' } : o)),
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

      logout: () =>
        set({
          user: { logged: false, phone: '', email: '', org: '' },
          account: { opened: false, openStep: 0 },
        }),
    }),
    {
      name: 'hst.app',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({
        user: s.user,
        account: s.account,
        watchlist: s.watchlist,
        orders: s.orders,
        hiddenChannels: s.hiddenChannels,
      }),
    },
  ),
);
