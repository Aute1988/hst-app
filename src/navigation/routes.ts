/** 导航路由类型定义 */

/** 5 个主 Tab */
export type MainTabKey = 'market' | 'watch' | 'open' | 'news' | 'me';

/** 根栈路由 */
export type RootStackParamList = {
  Tabs: undefined;
  /** 个股 / 指数详情 */
  Detail: { code: string };
  /** 搜索 */
  Search: undefined;
  /** 二级功能页 */
  Feature: { name: string };
  /** 下单面板 */
  Trade: { code?: string; side?: 'buy' | 'sell'; market?: string };
  /** 新股中心 */
  Ipo: undefined;
  /** 设置 */
  Settings: undefined;
  /** 账户中心 */
  AccountCenter: undefined;
  /** 消息中心 */
  Messages: undefined;
};

export const MAIN_TABS: { key: MainTabKey; label: string }[] = [
  { key: 'market', label: '市场' },
  { key: 'watch', label: '自选' },
  { key: 'open', label: '交易' },
  { key: 'news', label: '动态' },
  { key: 'me', label: '我的' },
];
