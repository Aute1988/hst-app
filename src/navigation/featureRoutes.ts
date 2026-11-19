/**
 * 功能名 → 路由 的统一映射
 *
 * 原型中的许多入口是「宫格 / 按钮 / 菜单项」，它们都指向同一批功能页。
 * 这里集中维护，避免各 Screen 各自硬编码导致跳错页。
 *
 * 注意：仅登记「已实现并注册到 RootNavigator」的路由，
 * 未实现的仍走 FeatureScreen 的占位骨架。
 */
import type { RootStackParamList } from './routes';

/** 已独立实现（拥有专属 Screen）的功能页 */
export type DedicatedRoute =
  | 'MyFunds'
  | 'Deposit'
  | 'Withdraw'
  | 'Convert'
  | 'FeeDetail'
  | 'MyOrders'
  | 'TradingHall'
  | 'Margin'
  | 'StrategicPlacement'
  | 'BlockTrade'
  | 'PrePostMarket'
  | 'FundFlow'
  | 'CustomerService'
  | 'Activities'
  | 'TradePermission'
  | 'HelpCenter'
  | 'Auth'
  | 'OpenAccount'
  | 'OpenLanding'
  | 'About'
  | 'Landscape'
  | 'AccountCenter'
  | 'Messages'
  | 'Settings'
  | 'Ipo'
  | 'Search'
  | 'WarrantCenter'
  | 'Ccass'
  | 'Rank'
  | 'Adr'
  | 'Otc'
  | 'OptionBoard'
  | 'Sector'
  | 'EarningsCalendar'
  | 'ChannelManage';

/** 功能名 → 路由名 */
export const FEATURE_ROUTES: Record<string, DedicatedRoute> = {
  // 资金
  我的资金: 'MyFunds',
  我的资产: 'MyFunds',
  资产: 'MyFunds',
  资金存入: 'Deposit',
  转入资金: 'Deposit',
  资金提取: 'Withdraw',
  转出资金: 'Withdraw',
  资金转换: 'Convert',
  费用明细: 'FeeDetail',
  手续费明细: 'FeeDetail',
  资金明细: 'FeeDetail',

  // 交易
  我的订单: 'MyOrders',
  交易大厅: 'TradingHall',
  融资融券: 'Margin',
  战略配售: 'StrategicPlacement',
  大宗交易: 'BlockTrade',
  盘前盘后榜: 'PrePostMarket',
  资金流向: 'FundFlow',

  // 服务
  /**
   * ⚠️⚠️ **2026-11-19** —— 「在线客服」**从路由表里移除**。
   *
   * 用户需求：所有「在线客服」入口都改为**弹出系统浏览器**打开
   * `https://www.xsklaa.cn/`（见 `src/utils/customerService.ts`），
   * 不再进 App 内的 `CustomerServiceScreen` 聊天页。
   *
   * ⇒ 保留映射会导致某个漏改的入口**静默跳进 App 内聊天页**，
   *    与用户预期不一致 ⇒ 直接删掉，让它落到 `FeatureScreen` 占位（更容易暴露问题）。
   */
  活动中心: 'Activities',
  交易权限: 'TradePermission',
  帮助中心: 'HelpCenter',

  // 账号
  登录: 'Auth',
  注册: 'Auth',
  开户: 'OpenAccount',
  开户进度: 'OpenAccount',
  立即开户: 'OpenLanding',
  关于华盛通: 'About',
  关于: 'About',
  横屏行情: 'Landscape',
  资产账户: 'AccountCenter',

  // 其他
  账户中心: 'AccountCenter',
  消息: 'Messages',
  消息中心: 'Messages',
  设置: 'Settings',
  新股中心: 'Ipo',
  我的新股: 'Ipo',
  新股IPO: 'Ipo',
  搜索: 'Search',
  频道管理: 'ChannelManage',
  活动: 'Activities',

  // 行情扩展
  轮证中心: 'WarrantCenter',
  数仓分析: 'Ccass',
  榜单: 'Rank',
  港股ADR: 'Adr',
  '港股 ADR': 'Adr',
  OTC: 'Otc',
  期权榜单: 'OptionBoard',
  行业板块: 'Sector',
  财报中心: 'EarningsCalendar',
  财报日历: 'EarningsCalendar',
};

/** 是否为已独立实现的功能页 */
export function hasDedicatedRoute(name: string): boolean {
  return name in FEATURE_ROUTES;
}

/**
 * 跳转到功能页。
 * @param name 功能名
 * @param navigate 导航器
 */
export function goToFeature(
  name: string,
  navigate: (route: keyof RootStackParamList) => void,
): void {
  const target = FEATURE_ROUTES[name];
  if (target) {
    navigate(target);
    return;
  }
  navigate('Feature');
}

/**
 * 功能名 → 路由（供需要传参的特殊入口使用）。
 * 例：`我的新股` → `Ipo` 但需要传 `{ tab: 'mine' }`。
 */
export function featureRouteOf(name: string): DedicatedRoute | undefined {
  return FEATURE_ROUTES[name];
}
