import React, { useRef, useEffect, useCallback, useState } from 'react';
import { View, StyleSheet, Platform, Animated, useWindowDimensions } from 'react-native';
import {
  NavigationContainer,
  DefaultTheme,
  DarkTheme,
  useNavigation,
  useRoute,
  type NavigationContainerRef,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { useRemoteUnreadCount } from '../hooks/useRemoteData';
import { BottomTabBar } from './BottomTabBar';
import { MarketScreen } from '../screens/MarketScreen';
import { WatchScreen } from '../screens/WatchScreen';
import { OpenScreen } from '../screens/OpenScreen';
import { NewsScreen } from '../screens/NewsScreen';
import { MeScreen } from '../screens/MeScreen';
import { DetailScreen } from '../screens/DetailScreen';
import { SearchScreen } from '../screens/SearchScreen';
import { FeatureScreen } from '../screens/FeatureScreen';
import { TradeScreen } from '../screens/TradeScreen';
import { IpoScreen } from '../screens/IpoScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { AccountCenterScreen } from '../screens/AccountCenterScreen';
import { MessagesScreen } from '../screens/MessagesScreen';
import { MyFundsScreen } from '../screens/MyFundsScreen';
import { DepositScreen } from '../screens/DepositScreen';
import { WithdrawScreen } from '../screens/WithdrawScreen';
import { ConvertScreen } from '../screens/ConvertScreen';
import { FundOrdersScreen } from '../screens/FundOrdersScreen';
import { FeeDetailScreen } from '../screens/FeeDetailScreen';
import { MyOrdersScreen } from '../screens/MyOrdersScreen';
import { TradingHallScreen } from '../screens/TradingHallScreen';
import { MarginScreen } from '../screens/MarginScreen';
import { StrategicPlacementScreen } from '../screens/StrategicPlacementScreen';
import { BlockTradeScreen } from '../screens/BlockTradeScreen';
import { PrePostMarketScreen } from '../screens/PrePostMarketScreen';
import { FundFlowScreen } from '../screens/FundFlowScreen';
import { CustomerServiceScreen } from '../screens/CustomerServiceScreen';
import { CustomerServiceWebScreen } from '../screens/CustomerServiceWebScreen';
import { ActivitiesScreen } from '../screens/ActivitiesScreen';
import { TradePermissionScreen } from '../screens/TradePermissionScreen';
import { TradePermissionDocScreen } from '../screens/TradePermissionDocScreen';
import { HelpCenterScreen } from '../screens/HelpCenterScreen';
import { AuthScreen } from '../screens/AuthScreen';
import { OpenAccountScreen } from '../screens/OpenAccountScreen';
import { OpenLandingScreen } from '../screens/OpenLandingScreen';
import { AboutScreen } from '../screens/AboutScreen';
import { DocScreen } from '../screens/DocScreen';
import { LandscapeScreen } from '../screens/LandscapeScreen';
import { WarrantCenterScreen } from '../screens/WarrantCenterScreen';
import { CcassScreen } from '../screens/CcassScreen';
import { RankScreen } from '../screens/RankScreen';
import { AdrScreen } from '../screens/AdrScreen';
import { OtcScreen } from '../screens/OtcScreen';
import { OptionBoardScreen } from '../screens/OptionBoardScreen';
import { SectorScreen } from '../screens/SectorScreen';
import { EarningsCalendarScreen } from '../screens/EarningsCalendarScreen';
import { ChannelManageScreen } from '../screens/ChannelManageScreen';
import { ManageWatchlistScreen } from '../screens/ManageWatchlistScreen';
import { ArticleScreen } from '../screens/ArticleScreen';
import { useAppStore } from '../store/useAppStore';
import { SubScreenProvider } from '../theme/SubScreenContext';
import { useWebDeepLink, flushDeepLink } from './webDeepLink';
import { TabVisibleProvider } from './tabVisibility';
import { useSubSlide } from '../hooks/useAnimations';
import { ErrorBoundary } from '../components/ErrorBoundary';
import type { RootStackParamList, MainTabKey } from './routes';

const Stack = createNativeStackNavigator<RootStackParamList>();

/**
 * 一级页内容区底部留白 —— 对应原型 `样式/components.css` L534：
 *   `.page>.scroll{ padding-bottom:12px }`
 *
 * ⚠️ 原型 `.pages{flex:1}` 与 `.tabbar{flex:none}` 是**同层 flex 兄弟节点**
 *   （`components.css` L41 / L247 / L568），底栏**不覆盖**内容区，
 *   因此内容区只需预留 12px 的常规留白，**不需要**再叠加底栏高度。
 *
 * 早期实现误把底栏当作浮层，预留了 58(条高)+8(下外边距)+16 = 82px，
 * 导致市场页 / 美股页滚动到底时留白远大于原型 —— 已修正为 12。
 */
export const TABBAR_CONTENT_PADDING = 12;

/**
 * ⚠️ **2026-11-19** —— 一级 Tab 页**常驻挂载**（不再卸载）。
 *
 * ## 为什么要改
 *
 * 原来用条件渲染：
 * ```tsx
 * {tab === 'market' && <MarketScreen />}
 * ```
 * ⇒ 切走 Tab ⇒ `MarketScreen` **被卸载** ⇒ 切回来 ⇒ **重新挂载**
 * ⇒ 所有 `useState` 归零、所有 `useEffect` 重跑
 * ⇒ **每次切回市场页都要重新加载一遍**（用户反馈的原始问题）。
 *
 * ## 现在的做法
 *
 * 5 个 Tab 页面**全部常驻**，不可见的用 `display: 'none'` 隐藏
 * （RN 原生支持，零布局开销）⇒ 切回来时**直接显示已有内容**，不重新请求。
 *
 * ⚠️ **但不是「5 个页面同时启动就一起发请求」** ——
 *    用**懒挂载**：只有**访问过的** Tab 才挂载；
 *    没访问过的 Tab 首次切到时才挂载（此时才发它的请求）。
 * ⇒ 启动时只挂载当前 Tab（市场页）⇒ 首屏请求量不变。
 *
 * ⚠️ **隐藏时要暂停轮询** —— 否则 5 个页面的定时器一起跑，
 *    后端压力 ×5。⇒ 用 `TabVisibleProvider` 告诉页面可见性，
 *    页面自己决定要不要跑定时器。
 */
function TabPane({
  visible,
  children,
}: {
  visible: boolean;
  children: React.ReactNode;
}) {
  return (
    <TabVisibleProvider visible={visible}>
      {/**
       * ⚠️ **`display: 'none'` 而不是 `opacity: 0`** ——
       *   `opacity` 只是视觉隐藏，页面**仍然参与布局**（占位、滚动、命中测试）
       *   ⇒ 会有「看不见但能点到」的问题。
       *   `display: 'none'` 则完全不参与布局，RN 原生支持。
       */}
      <View
        style={[st.pane, !visible && st.paneHidden]}
        pointerEvents={visible ? 'auto' : 'none'}
      >
        {children}
      </View>
    </TabVisibleProvider>
  );
}

/**
 * 5 个主 Tab 的内容区（自行渲染以控制底部栏）。
 */
function TabsScreen() {
  /**
   * ⚠️ 当前 Tab 的**唯一权威来源是 store**（`useAppStore.tab`）。
   *
   * 原型 `index.html` 的 `switchTab(t)` 是全局函数，所有页面（频道管理、
   * `needAcct` 拦截跳转等）都能直接切 Tab；RN 没有全局导航函数，
   * 故统一收敛到 store，页面侧调用 `setTab('open')` 即可切换。
   */
  const tab = useAppStore((s) => s.tab);
  const opened = useAppStore((s) => s.account.opened);
  const setStoreTab = useAppStore((s) => s.setTab);
  /**
   * ⚠️ **2026-11-19** —— **已访问过的 Tab**（懒挂载用）。
   *
   * 由 store 的 `setTab` 维护（**不在 effect 里 setState** ⇒ 无级联渲染）。
   * ⚠️ **不持久化**（不在 `partialize` 里）⇒ 每次冷启动只挂载「市场」页。
   */
  const visitedTabs = useAppStore((s) => s.visitedTabs);

  const handleChange = useCallback(
    (key: MainTabKey) => {
      setStoreTab(key);
    },
    [setStoreTab],
  );

  /**
   * 审计工具（`scripts/page-audit.mjs`）通过 `?tab=market` 直达指定主 Tab。
   * 仅 Web 生效，生产无副作用。
   */
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onTab = (e: Event) => {
      const key = (e as CustomEvent<string>).detail as MainTabKey;
      if (['market', 'watch', 'open', 'news', 'me'].includes(key)) {
        setStoreTab(key);
      }
    };
    window.addEventListener('hst:set-tab', onTab);
    return () => window.removeEventListener('hst:set-tab', onTab);
  }, [setStoreTab]);

  return (
    <View style={st.root} testID="route-Tabs">
      <View style={st.content}>
        {visitedTabs.includes('market') ? (
          <TabPane visible={tab === 'market'}>
            <MarketScreen />
          </TabPane>
        ) : null}
        {visitedTabs.includes('watch') ? (
          <TabPane visible={tab === 'watch'}>
            <WatchScreen />
          </TabPane>
        ) : null}
        {visitedTabs.includes('open') ? (
          <TabPane visible={tab === 'open'}>
            <OpenScreen />
          </TabPane>
        ) : null}
        {visitedTabs.includes('news') ? (
          <TabPane visible={tab === 'news'}>
            <NewsScreen />
          </TabPane>
        ) : null}
        {visitedTabs.includes('me') ? (
          <TabPane visible={tab === 'me'}>
            <MeScreen />
          </TabPane>
        ) : null}
      </View>
      <BottomTabBar active={tab} onChange={handleChange} opened={opened} />
    </View>
  );
}

/**
 * 二级页包装 —— 对应原型 `push()` 动态插入的 `<div class="sub">`。
 *
 * 原型 `样式/components.css` L473：`.sub .blk:after{display:none}`
 * —— 二级页容器内的 `.blk` 不显示 HUD 四角刻线。
 *
 * 这里统一包裹所有非 `Tabs` 路由，避免逐页传参遗漏。
 *
 * `testID={'route-' + routeName}` 供**代码级审计工具**（`scripts/dom-diff.mjs`）
 * 精确定位 RN 侧页面根节点，避免把底层 Tab 页一起比对。
 *
 * ⚠️ **转场动效**（原型 `components.css` L260-261）：
 *   `.sub{ transform:translateX(100%); transition:transform .28s ease }`
 *   `.sub.in{ transform:none }`
 * —— 二级页从**右向左覆盖**一级页（用户反馈：现在是瞬间切换）。
 *   RN 的 `native-stack` 动画只在 iOS/Android 生效，Web 端无动画，
 *   故这里在 Web 端用 `Animated` 手动补齐（原生端保持系统转场，避免双重动画）。
 */
/**
 * 二级页包装 —— 对应原型 `push()` 动态插入的 `<div class="sub">`。
 *
 * ⚠️ **必须缓存组件类型**（用户需求：切换主题/字号/涨跌色时，
 *    二级页不应重新从左边弹出来一次）。
 *
 * 背景：`sub(Component, name)` 每次调用都会**新建**一个函数组件。
 * 若在 JSX 里直接写 `component={sub(SettingsScreen, 'Settings')}`，
 * 则每次 `RootNavigator` 重渲染（切换主题 / 字号 / 涨跌色都会触发）
 * 都会得到一个**新的组件类型** ⇒ React 认为路由组件变了
 * ⇒ **卸载并重新挂载**整页 ⇒ `.sub` 的滑入动画重播（页面从左边弹出来）。
 *
 * 解决：用模块级 `Map` 按 `routeName` 缓存包装组件，
 * 保证同一路由**永远返回同一个组件类型** ⇒ 只更新 props，不重挂载。
 */
const SUB_CACHE = new Map<string, { component: React.ComponentType<never>; inner: unknown }>();

function sub<P extends object>(Component: React.ComponentType<P>, routeName: string) {
  const cached = SUB_CACHE.get(routeName);
  /**
   * ⚠️ 同时校验内层组件的 identity ——
   *    开发环境热更新（HMR）时组件引用会变，此时必须重建包装组件，
   *    否则会渲染到旧版本的页面。
   */
  if (cached && cached.inner === Component) {
    return cached.component as React.ComponentType<P>;
  }

  function SubScreen(props: P) {
    const { width } = useWindowDimensions();
    const navigation = useNavigation();
    /** 是否已推入（Web 端用于驱动滑入动画） */
    const [entered, setEntered] = useState(false);
    /** 回退时是否正在播放退出动画 */
    const [exiting, setExiting] = useState(false);

    /**
     * 组件挂载即为「推入」。
     *
     * 原型 `push()`：`d.classList.add('in')` → `.sub` 的 `transform` 从
     * `translateX(100%)` 过渡到 `none`（280ms ease）。
     */
    useEffect(() => {
      const t = setTimeout(() => setEntered(true), 16);
      return () => clearTimeout(t);
    }, []);

    /**
     * 回退动画 —— 原型 `pop()`：
     *   `d.classList.remove('in')` → `.sub` 变回 `translateX(100%)`（向左退出）
     *   → 300ms 后 `d.remove()`。
     *
     * RN 的 `native-stack` 在 Web 端会**立即**卸载被 pop 的路由，
     * 故这里用 `beforeRemove` 拦截，先播完退出动画再真正出栈。
     */
    useEffect(() => {
      if (Platform.OS !== 'web') return undefined;
      return navigation.addListener('beforeRemove', (e) => {
        if (exiting) return;
        e.preventDefault();
        setExiting(true);
        setEntered(false);
        setTimeout(() => navigation.dispatch(e.data.action), 300);
      });
    }, [exiting, navigation]);

    const slide = useSubSlide(entered, width);

    return (
      <SubScreenProvider>
        <ErrorBoundary routeName={routeName}>
          <Animated.View
            testID={`route-${routeName}`}
            style={[{ flex: 1 }, Platform.OS === 'web' ? slide : null]}
          >
            <Component {...props} />
          </Animated.View>
        </ErrorBoundary>
      </SubScreenProvider>
    );
  }

  // 缓存包装组件 —— 保证同一路由的组件类型稳定（见上方说明）
  SUB_CACHE.set(routeName, {
    component: SubScreen as unknown as React.ComponentType<never>,
    inner: Component,
  });
  return SubScreen;
}

/**
 * ⭐⭐⭐ **2026-11-29** —— **`Trade` 弹层的独立错误边界**。
 *
 * ## 为什么需要
 *
 * 用户反馈（2026-11-29）：
 * > 「在资产、持仓分布这里，来回点击持仓弹出买卖框，2~3 次就会弹出页面加载失败」
 *
 * `TradeScreen` 之前直接挂在 `<Stack.Screen>` 上 ⇒ **没有路由级边界**
 * ⇒ 弹层里任何渲染异常都会冒泡到根 `App.tsx` 的 `ErrorBoundary`
 * ⇒ **整屏被替换成「页面加载失败」**（用户看到的兜底页）。
 *
 * ⇒ 现在：弹层自己兜住 ⇒ 只替换弹层那一块 ⇒ **底层页面完好**，
 *    用户点「重试」即可重新打开。
 *
 * ⚠️ `resetKeys` 传路由 key ⇒ 路由参数变化（换股票 / 换方向）后自动恢复。
 */
/**
 * ⚠️ `TradeScreen` 自己用 `useRoute` / `useNavigation` 取参数
 *    ⇒ **不需要任何 props** ⇒ 包装组件也不接收 props。
 */
function TradeScreenGuarded() {
  const route = useRoute();
  const code = (route?.params as { code?: string } | undefined)?.code ?? '';
  return (
    <ErrorBoundary routeName="Trade" resetKeys={[code]}>
      <TradeScreen />
    </ErrorBoundary>
  );
}

export function RootNavigator() {
  const { colors, isDark } = useTheme();
  const navRef = useRef<NavigationContainerRef<RootStackParamList>>(null);
  useWebDeepLink();

  /**
   * ⚠️ **2026-11-14 内测反馈 #1** —— 全局拉取站内信未读数。
   *
   * 角标在「市场 / 自选 / 我的」三个 Tab 的右上角，
   * 若只在消息页拉取 ⇒ 其它页面显示的是**持久化的旧数据**
   * ⇒ 「没有信息却显示数字 / 数字与内容对不上」。
   */
  useRemoteUnreadCount();

  const navTheme = {
    ...(isDark ? DarkTheme : DefaultTheme),
    colors: {
      ...(isDark ? DarkTheme : DefaultTheme).colors,
      primary: colors.ac,
      background: colors.bg,
      card: colors.card,
      text: colors.t1,
      border: colors.line,
    },
  };

  return (
    <NavigationContainer
      ref={navRef}
      theme={navTheme}
      onReady={() => flushDeepLink(navRef)}
    >
      <Stack.Navigator
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bg },
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen name="Tabs" component={TabsScreen} />
        <Stack.Screen name="Detail" component={sub(DetailScreen, 'Detail')} />
        <Stack.Screen name="Search" component={sub(SearchScreen, 'Search')} />
        <Stack.Screen name="Feature" component={sub(FeatureScreen, 'Feature')} />
        {/*
         * `Trade` / `Auth` 在原型中是「底部弹层 `#sheet`」而非二级页 `.sub`
         * （`index.html`: `openSheet()` → `$('#sheet').innerHTML=html`），
         * 故不包裹 `SubScreenProvider`，保持 HUD 角标。
         *
         * ⚠️ `animation: 'none'` + `contentStyle` 透明：
         *   1. 原型 `.sheet` 是 `position:absolute; bottom:0` 的**弹层**，
         *      底层页面**仍然可见**（用户需求 14：弹窗时背景要保留「我的」页面）。
         *      `native-stack` 的 `transparentModal` 若带 `contentStyle.backgroundColor`
         *      会铺满一整屏，把底层页面盖住 → 必须设为 `transparent`。
         *   2. 转场动画由页面内的 `useSheetSlide`（原型 `.sheet` transform .28s）
         *      统一实现，避免与原生转场**双重动画**。
         */}
        {/**
         * ⭐⭐⭐ **2026-11-29 修复 —— `Trade` 弹层加**独立**错误边界**。
         *
         * ## 用户反馈
         *
         * > 「在资产、持仓分布这里，来回点击持仓弹出买卖框，2~3 次就会弹出页面加载失败」
         *
         * ## 根因
         *
         * `TradeScreen` 之前**直接**挂在 `<Stack.Screen>` 上 ⇒ 没有路由级边界
         * ⇒ 弹层里任何一次渲染异常（`MARKET_RULES[initial.mkt]` 越界、
         * 行情字段缺失、后端返回异常类型 …）都会**冒泡到根 `App.tsx` 的边界**
         * ⇒ **整屏被替换成「页面加载失败」**（用户看到的就是这个）。
         *
         * ## 修法
         *
         * 给 `Trade` 单独套一个 `ErrorBoundary` ⇒
         * - 弹层出错 ⇒ **只替换弹层那一块** ⇒ 底层「持仓分布」页面**完好**；
         * - 用户可以点「重试」再打开一次 ⇒ **不会整页崩掉**。
         *
         * ⚠️ 与 `sub()` 包装的二级页一样，`resetKeys` 传路由 key
         *    ⇒ 路由参数变化后自动恢复。
         */}
        <Stack.Screen
          name="Trade"
          component={TradeScreenGuarded}
          options={{
            presentation: 'transparentModal',
            animation: 'none',
            contentStyle: { backgroundColor: 'transparent' },
          }}
        />
        <Stack.Screen name="Ipo" component={sub(IpoScreen, 'Ipo')} />
        <Stack.Screen name="Settings" component={sub(SettingsScreen, 'Settings')} />
        <Stack.Screen name="AccountCenter" component={sub(AccountCenterScreen, 'AccountCenter')} />
        <Stack.Screen name="Messages" component={sub(MessagesScreen, 'Messages')} />
        <Stack.Screen name="MyFunds" component={sub(MyFundsScreen, 'MyFunds')} />
        <Stack.Screen name="Deposit" component={sub(DepositScreen, 'Deposit')} />
        <Stack.Screen name="Withdraw" component={sub(WithdrawScreen, 'Withdraw')} />
        <Stack.Screen name="Convert" component={sub(ConvertScreen, 'Convert')} />
        {/* ⚠️ 用户需求 1 / 2：充值订单 / 提现订单 */}
        <Stack.Screen name="FundOrders" component={sub(FundOrdersScreen, 'FundOrders')} />
        <Stack.Screen name="FeeDetail" component={sub(FeeDetailScreen, 'FeeDetail')} />
        <Stack.Screen name="MyOrders" component={sub(MyOrdersScreen, 'MyOrders')} />
        <Stack.Screen name="TradingHall" component={sub(TradingHallScreen, 'TradingHall')} />
        <Stack.Screen name="Margin" component={sub(MarginScreen, 'Margin')} />
        <Stack.Screen name="StrategicPlacement" component={sub(StrategicPlacementScreen, 'StrategicPlacement')} />
        <Stack.Screen name="BlockTrade" component={sub(BlockTradeScreen, 'BlockTrade')} />
        <Stack.Screen name="PrePostMarket" component={sub(PrePostMarketScreen, 'PrePostMarket')} />
        <Stack.Screen name="FundFlow" component={sub(FundFlowScreen, 'FundFlow')} />
        <Stack.Screen name="CustomerService" component={sub(CustomerServiceScreen, 'CustomerService')} />
        {/**
         * ⚠️ **2026-11-19** —— 「在线客服」改为 **App 内嵌 WebView**（不跳浏览器）。
         */}
        <Stack.Screen
          name="CustomerServiceWeb"
          component={sub(CustomerServiceWebScreen, 'CustomerServiceWeb')}
        />
        <Stack.Screen name="Activities" component={sub(ActivitiesScreen, 'Activities')} />
        <Stack.Screen name="TradePermission" component={sub(TradePermissionScreen, 'TradePermission')} />
        <Stack.Screen name="TradePermissionDoc" component={sub(TradePermissionDocScreen, 'TradePermissionDoc')} />
        <Stack.Screen name="HelpCenter" component={sub(HelpCenterScreen, 'HelpCenter')} />
        <Stack.Screen
          name="Auth"
          component={AuthScreen}
          options={{
            presentation: 'transparentModal',
            animation: 'none',
            contentStyle: { backgroundColor: 'transparent' },
          }}
        />
        <Stack.Screen name="OpenAccount" component={sub(OpenAccountScreen, 'OpenAccount')} />
        <Stack.Screen name="OpenLanding" component={sub(OpenLandingScreen, 'OpenLanding')} />
        <Stack.Screen name="About" component={sub(AboutScreen, 'About')} />
        <Stack.Screen name="Doc" component={sub(DocScreen, 'Doc')} />
        <Stack.Screen name="Landscape" component={sub(LandscapeScreen, 'Landscape')} />
        <Stack.Screen name="WarrantCenter" component={sub(WarrantCenterScreen, 'WarrantCenter')} />
        <Stack.Screen name="Ccass" component={sub(CcassScreen, 'Ccass')} />
        <Stack.Screen name="Rank" component={sub(RankScreen, 'Rank')} />
        <Stack.Screen name="Adr" component={sub(AdrScreen, 'Adr')} />
        <Stack.Screen name="Otc" component={sub(OtcScreen, 'Otc')} />
        <Stack.Screen name="OptionBoard" component={sub(OptionBoardScreen, 'OptionBoard')} />
        <Stack.Screen name="Sector" component={sub(SectorScreen, 'Sector')} />
        <Stack.Screen name="EarningsCalendar" component={sub(EarningsCalendarScreen, 'EarningsCalendar')} />
        <Stack.Screen name="ChannelManage" component={sub(ChannelManageScreen, 'ChannelManage')} />
        <Stack.Screen name="ManageWatchlist" component={sub(ManageWatchlistScreen, 'ManageWatchlist')} />
        <Stack.Screen name="Article" component={sub(ArticleScreen, 'Article')} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  content: { flex: 1 },
  /**
   * ⚠️ **2026-11-19** —— Tab 面板占满内容区。
   *
   * ⚠️ **必须 `flex: 1`** —— 否则页面高度塌缩成内容高度，
   *    `ScrollView` 的滚动区域会算错（原型 `.pages{flex:1}`）。
   */
  pane: { flex: 1 },
  /** 隐藏态 —— `display:none` 让页面完全不参与布局 */
  paneHidden: { display: 'none' },
});
