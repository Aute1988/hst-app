/**
 * 自选页 —— 对应原型
 *   `组件/自选/15_登录提示条.html`  .loginbar
 *   `组件/自选/16_列表工具栏.html`  .lbar
 *   `组件/自选/17_空状态.html`      .empty
 *   `组件/自选/18_自选股列表.html`  .srow / .icards / .pager
 *
 * 交互（对齐原型 `index.html`）：
 *   setW('全部'|'A股'|'港股'|'美股')       Tab 切换
 *   sortW(1|2)                             排序（最新价 / 涨跌幅），再点切换升降序
 *   S.spark = !S.spark                     走势模式
 *   openManage() / mvTop(i) / 删除          管理自选（置顶、删除）
 *   toggleWatch(k)                         加入 / 删除自选
 *   `data-clock`                           交易状态时钟（每秒跳动）
 */
import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Animated,
  Easing,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent, Platform } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { cardShadowCss, glowShadowCss } from '../theme/shadows';
import { Header, Block, SectionHeader, TabBar, EmptyState, HeaderIcon, MailButton, MoreButton } from '../components/ui';
import { ScalePressable } from '../components/press';
import { StockRow, Ticker, IndexCard } from '../components/market';
import { findQuote } from '../data/quotes';
import { useAppStore } from '../store/useAppStore';
import { useToast } from '../components/toast';
import { useMarketClock, useQuotesVersion, setFocusMarket } from '../hooks/useLiveQuotes';
import { marketStatusText, marketClockText, useTradeTimeVersion } from '../utils/marketSession';
import { calcChange } from '../utils/format';
import { useRemoteWatchlist, useRemoteIndices, useRemoteTrends } from '../hooks/useRemoteData';
import { isAuditMode } from '../utils/audit';
import { applyRemoteQuotes } from '../api/remoteCache';
import * as api from '../api';
import { Palette, Search, Trend, Phone, Gear, 自选空状态 } from '../icons/generated';
import type { RootStackParamList } from '../navigation/routes';
import type { MarketKey } from '../types/market';
import { TABBAR_CONTENT_PADDING } from '../navigation/RootNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const TABS = ['全部', 'A股', '港股', '美股'];
const LABEL_TO_MKT: Record<string, MarketKey | undefined> = {
  A股: 'CN',
  港股: 'HK',
  美股: 'US',
};

/** 指数分页市场（原型 `.pager` 中的页） */
const PAGER_MKTS: MarketKey[] = ['CN', 'HK', 'US'];
const MK_TITLE: Record<MarketKey, string> = { CN: 'A股', HK: '港股', US: '美股' };

/** 排序方式：`null` 为默认（按自选顺序） */
type SortKey = 'price' | 'pct';

/**
 * 排序三角箭头 —— 对应原型 `.lbar .cols span:after`
 *   `.lbar .cols span:after{ content:""; display:inline-block; margin-left:3px;
 *     border:4px solid transparent; border-top:0; border-bottom:5px solid #aaa;
 *     transform:rotate(135deg) translate(-1px,-1px) }`
 *
 * ⚠️ 用户反馈（本轮）：
 *   1. 「点一个最新价，最新价和涨跌幅的三角形就一起转了」
 *      ⇒ 方向状态必须**按列独立**（见 `sortDir`），不能共用一个全局值。
 *   2. 「三角形不会动」
 *      ⇒ 之前首次点击时方向值没变（`true → true`），
 *        `Animated.timing` 目标值相同 ⇒ 不产生任何过渡。
 *        现在**未激活的列朝上、激活后按方向朝上/朝下**，
 *        首次点击必然发生 180° 翻转 ⇒ 一定有动画。
 *
 * 朝向语义：
 *   - 未激活（灰色）= 顶点**朝上**，表示「点一下按此列升序排」
 *   - 激活 + 降序   = 顶点**朝下**（数值大的排后面）
 *   - 激活 + 升序   = 顶点**朝上**（数值大的排前面）
 */
function SortArrow({ active, desc }: { active: boolean; desc: boolean }) {
  const { colors } = useTheme();
  /**
   * 进度：`0` = 顶点朝上，`1` = 顶点朝下。
   * 用 0/1 做**数值**进度，输出端再转成带单位的角度字符串。
   */
  /**
   * ⚠️ 用 `useState` 惰性创建（而非 `useRef`）——
   *    eslint `react-hooks/refs` 不允许在**渲染期**读取 ref 的 `.current`，
   *    而 `Animated.Value` 需要在渲染期被 `interpolate` 读取。
   */
  const [prog] = useState(() => new Animated.Value(active && desc ? 1 : 0));

  /** 目标朝向：未激活 → 朝上；激活 → 按 `desc` */
  const target = active && desc ? 1 : 0;

  useEffect(() => {
    Animated.timing(prog, {
      toValue: target,
      duration: 260,
      easing: Easing.bezier(0.2, 0.8, 0.2, 1),
      /**
       * ⚠️ `useNativeDriver: false` —— Web 端（RNW）原生驱动不支持纯 `rotate` 插值，
       *    会导致 transform 完全不生效。
       */
      useNativeDriver: false,
    }).start();
  }, [target, prog]);

  const fg = active ? colors.ac : colors.t3;

  /**
   * ⚠️ 关键：`rotate` 的插值输出必须**带 deg 单位**。
   *
   *    实测证据（RNW / react-native-web 0.21）：
   *      · 输出数值 `180` → RNW 生成非法的 `rotate(180)`（CSS 角度缺单位）→
   *        浏览器直接丢弃 ⇒ `transform: none`，三角连朝向都不对。
   *      · 输出字符串 `'180deg'` → RNW 正常渲染成 `matrix(-1,0,0,-1,0,0)`。
   */
  const rotate = prog.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '180deg'],
  });

  return (
    <Animated.View style={[st.sortArrow, { transform: [{ rotate }] }]}>
      <Svg width={9} height={6} viewBox="0 0 9 6">
        {/* 顶点朝上（升序 / 未激活）；旋转 180° 后变成顶点朝下（降序） */}
        <Path d="M4.5 0 L9 6 L0 6 Z" fill={fg} />
      </Svg>
    </Animated.View>
  );
}

/**
 * 指数分页器 —— 对应原型
 *   `.pager { display:flex; overflow-x:auto; scroll-snap-type:x mandatory }`
 *   `.pager > .pg { flex:none; width:100%; scroll-snap-align:start }`
 *   `.dots` 指示点随滚动同步
 */
function PagerTabs({
  items,
  onPressCode,
}: {
  items: { key: string; title: string; status: string; codes: string[] }[];
  onPressCode: (code: string) => void;
}) {
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  /**
   * 卡片所在 Block 左右各 **8px** 外边距、Block 内部无额外 padding
   * （原型 `20261102.html` L87505 `@media (max-width:480px)`：`.blk{margin-left:8px;margin-right:8px}`）
   */
  const pageW = width - 16;
  /**
   * 指数卡宽度 —— 对应原型 `.icard { width: calc((100% - 16px)/3) }`
   * 可用宽 = pageW - `.icards` 左右内边距(8×2)，再减去 2 个 8px 间隙后三等分。
   */
  const cardW = Math.floor((pageW - 16 - 16) / 3);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / pageW);
    if (i !== index) setIndex(i);
  };

  return (
    <View>
      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        snapToInterval={pageW}
        decelerationRate="fast"
        onMomentumScrollEnd={onScroll}
        onScroll={onScroll}
        scrollEventThrottle={16}
      >
        {items.map((it) => (
          <View key={it.key} style={{ width: pageW }}>
            <SectionHeader title={it.title} sub={it.status} />
            <View style={st.pagerCards}>
              {it.codes.map((code) => (
                <IndexCard
                  key={code}
                  code={code}
                  width={cardW}
                  onPress={() => onPressCode(code)}
                />
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
      {/**
       * ⚠️ 原型 `.pager` 下方有一排 `.dots`（分页指示点）。
       *   但用户明确要求「所有卡片这三个用来切换的点都删除，因为它们没有作用」，
       *   故 RN 端**不渲染**该指示点（分页仍可左右滑动切换市场）。
       *   参考：`index.html` L1001 的 `<div class="dots" id="wDots">`。
       */}
    </View>
  );
}

export function WatchScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, cycleTheme, headerFg } = useTheme();
  const { showToast } = useToast();

  const [tab, setTab] = useState('全部');
  /** 走势模式 */
  const [spark, setSpark] = useState(false);
  /**
   * 排序方式
   * `null` = 默认顺序（原型 `S.sort=0`，按自选顺序）
   * `'price'` = 按最新价（原型 `S.sort=1`）
   * `'pct'` = 按涨跌幅（原型 `S.sort=2`）
   *
   * 原型排序恒为降序（`Q[b].p-Q[a].p`），再点一次恢复默认，故无升降序切换。
   */
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  /**
   * ⚠️ **每列独立**的排序方向（用户本轮反馈：点「最新价」时「涨跌幅」的三角不能跟着转）。
   *
   *   `true`  = 该列降序（数值大的排后面；三角顶点**朝下**）
   *   `false` = 该列升序（数值大的排前面；三角顶点**朝上**）
   *
   * 之前用一个全局 `sortDesc` 供两列共用 ⇒ 两列三角同时翻转。
   * 改为 `Record<SortKey, boolean>` 后，每列只受自己的点击影响。
   */
  const [sortDir, setSortDir] = useState<Record<SortKey, boolean>>({
    price: true,
    pct: true,
  });
  /** 当前**生效**列的方向（未选任何列时为 null） */
  const activeDesc = sortKey ? sortDir[sortKey] : null;

  const watchlist = useAppStore((s) => s.watchlist);
  const logged = useAppStore((s) => s.user.logged);

  /**
   * ⭐ **纯本地自选**（2026-11-16）—— 后端确认「自选不需要接口，直接在本地存储」。
   */
  useRemoteWatchlist();

  /** 交易状态时钟（原型 `data-clock`，每秒跳动） */
  const clock = useMarketClock();

  /**
   * 各市场交易状态（原型 `mktStatus`）。
   *
   * ⚠️ **2026-11-13**：原型是写死的「交易中 <clock>」，
   *   ⇒ 收盘后仍显示「交易中」（用户反馈的 bug）。
   *   ⇒ 改为按真实交易时段判断（见 `src/utils/marketSession.ts`）。
   *
   * ⭐⭐ **2026-11-18** —— 时段来自**后端** `GET /config/trade-time`
   *   ⇒ 订阅版本号，后端到位后文案自动更新。
   */
  const tradeTimeVersion = useTradeTimeVersion();
  /**
   * ⭐⭐ **2026-11-19** —— 时钟改用**各市场自己的时区**（后端 `markets[mkt].tz`）。
   *
   * 之前用**设备本地时间**（`useMarketClock`）⇒ 海外设备 / 设备时钟被改时，
   * 「交易中」后面的时钟与状态判定（用后端 `serverTime`）**对不上**。
   */
  const mktStatus = useCallback(
    (m: MarketKey) => marketStatusText(m, marketClockText(m)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clock, tradeTimeVersion],
  );

  /**
   * 指数分页市场 —— 对应原型 `renderWatch()`（index.html:1454-1459）：
   *   const m = W_MAP[S.wTab];
   *   const mkts = m ? [m] : ['CN','HK','US'];
   *
   * ⚠️ 用户需求 10：切换「港股 / 美股」Tab 时必须显示**对应市场的指数**，
   *    而不是一直显示上证指数 ⇒ 单市场 Tab 时分页器只渲染该市场一页。
   */
  const pagerMkts = LABEL_TO_MKT[tab] ? [LABEL_TO_MKT[tab] as MarketKey] : PAGER_MKTS;

  /**
   * ⭐⭐⭐ **2026-11-29 P0 性能** —— **切换市场时同步「行情轮询焦点」**。
   *
   * 全局轮询现在**只拉当前可见市场**（见 `useLiveQuotes.ts` 的 `focusMarket`）
   * ⇒ 切到港股 / 美股 Tab 时必须把焦点切过去，否则价格**永远不刷新**。
   *
   * ⚠️ 「全部」Tab（无 `mkt`）⇒ **不动焦点**（保持上一个单市场的焦点）。
   */
  const tabMkt = LABEL_TO_MKT[tab];
  useEffect(() => {
    if (tabMkt) setFocusMarket(tabMkt);
  }, [tabMkt]);

  /**
   * ⚠️⚠️ **2026-11-29 用户要求** —— **休市日提示已从所有市场移除**。
   *
   * 原来这里调 `useMarketHolidayNotice` / `useMarketsHolidayNotice` 拿
   * 「今日 X 股休市 · 展示的是…收盘快照」的横幅数据
   * ⇒ 现在**不再调用**（横幅组件也已删除）。
   *
   * ⚠️ 连带收益：这些 Hook 会订阅 `GET /config/trade-time`
   *   ⇒ 少一个请求 / 少一次轮询 ⇒ **首屏更快**。
   */

  /**
   * 跑马灯指数 —— **纯后端**（`GET /market/indices`）。
   *
   * ⚠️ **2026-11-12：静态 `TICKER_CODES` 已删除** ——
   *    顺序按后端返回顺序，不再有静态优先列表。
   */
  const { list: backendIdx } = useRemoteIndices();
  const tickerCodes = useMemo(() => {
    return backendIdx
      .map((i) => i.code)
      .filter((c) => !!c);
  }, [backendIdx]);

  /** 指数概览分页 —— 按市场分组的后端指数清单 */
  const idxByMkt = useMemo(() => {
    const g: Record<MarketKey, string[]> = { CN: [], HK: [], US: [] };
    backendIdx.forEach((i) => {
      if (i.mkt && g[i.mkt]) g[i.mkt].push(i.code);
    });
    return g;
  }, [backendIdx]);

  /**
   * ⭐⭐ **2026-11-23 修复** —— **自选股的行情必须能拉到**。
   *
   * ## 背景（用户反馈「首页自选点击 + 号不会添加自选」）
   *
   * `visible` 的过滤条件是 `findQuote(c)` —— **行情表里没有的代码会被直接丢弃**。
   * 而热门榜（`/market/rank`）、搜索结果（`/market/search`）的标的
   * **不一定在** `ALL_QUOTES` 里 ⇒ 加了自选却**看不见**。
   *
   * ⇒ 现在：自选列表里**缺行情的代码**会被**精确补拉**（`?codes=` 实测 ~90ms）
   *    ⇒ 加了自选就一定能显示。
   */
  const quotesVersion = useQuotesVersion();
  useEffect(() => {
    if (isAuditMode()) return;
    const missing = watchlist.filter((c) => !findQuote(c));
    if (!missing.length) return undefined;
    let alive = true;
    api.market
      .fetchQuotes(undefined, missing)
      .then((list) => {
        if (!alive) return;
        if (list?.length) applyRemoteQuotes(list);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watchlist.join(','), quotesVersion]);

  /** 过滤自选股 */
  const visible = useMemo(() => {
    const mkt = LABEL_TO_MKT[tab];
    const list = mkt
      ? watchlist.filter((c) => findQuote(c)?.mkt === mkt)
      : watchlist.filter((c) => findQuote(c));
    return list;
  }, [watchlist, tab, quotesVersion]);

  /**
   * 列表排序 —— 对应原型 `index.html:1204-1207`
   *   const MO={CN:0,HK:1,US:2};
   *   const inner = S.sort===2 ? 按涨跌幅 : S.sort===1 ? 按最新价 : 按自选顺序;
   *   list = [...list].sort((a,b)=>(MO[Q[a].mkt]-MO[Q[b].mkt]) || inner(a,b));
   * 即：先按市场优先级（A股→港股→美股）分组，同市场内再按所选字段排序。
   */
  const sortedCodes = useMemo(() => {
    const MO: Record<MarketKey, number> = { CN: 0, HK: 1, US: 2 };
    const dir = activeDesc === null ? 1 : activeDesc ? 1 : -1;
    const inner = (a: string, b: string) => {
      const qa = findQuote(a);
      const qb = findQuote(b);
      if (!qa || !qb) return 0;
      if (sortKey === 'pct') {
        /**
         * ⚠️ **2026-11-13** —— 涨跌幅优先用**后端 `change`**。
         *   （后端 `prev` 对 CN/HK 不可信，自算会恒为 0 ⇒ 排序无意义）
         */
        const pa = calcChange(qa.p, qa.prev, qa.change).pct;
        const pb = calcChange(qb.p, qb.prev, qb.change).pct;
        return (pb - pa) * dir;
      }
      if (sortKey === 'price') return (qb.p - qa.p) * dir;
      // 默认：按自选顺序
      return watchlist.indexOf(a) - watchlist.indexOf(b);
    };
    return [...visible].sort(
      (a, b) =>
        (MO[findQuote(a)?.mkt ?? 'CN'] - MO[findQuote(b)?.mkt ?? 'CN']) || inner(a, b),
    );
  }, [visible, sortKey, activeDesc, watchlist]);

  /**
   * ⭐ **2026-11-15 用户需求** —— 「自选的走势线需要将拉取的数据改至 100 条」。
   *
   * ⇒ 走势模式下批量拉 100 根 1 分钟 K 线（`period=min`），
   *   迷你走势线画真实分时曲线（不再是两点直线）。
   *
   * ⚠️ 只在**走势模式打开**时才拉（关闭时不需要，省流量）。
   */
  useRemoteTrends(spark ? sortedCodes : [], 'min');

  /**
   * 点击排序 —— 对应原型 `sortW(n)`（index.html:1217）
   *   S.sort = S.sort===n ? 0 : n;   // 同字段再点一次 → 恢复默认排序
   *   toast: 按最新价排序 / 按涨跌幅排序 / 已恢复默认排序
   *
   * ⚠️ 用户反馈（本轮）：
   *   1. **只动被点的那一列** ⇒ 方向状态按列存（`sortDir`），不共用全局值。
   *   2. **每列三态循环**（与三角朝向一一对应）：
   *        未激活（顶点朝上）→ 点一下：激活 + **降序**（顶点朝下）
   *        再点   → 翻成**升序**（顶点朝上）
   *        再点   → 恢复默认排序（顶点回朝上、灰色）
   *      每次点击只改**自己那一列**的方向，兄弟列纹丝不动。
   */
  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      if (sortDir[key]) {
        // 当前是降序（顶点朝下）→ 翻成升序（顶点朝上）
        setSortDir((s) => ({ ...s, [key]: false }));
        showToast(key === 'price' ? '按最新价升序' : '按涨跌幅升序');
      } else {
        // 当前是升序 → 恢复默认排序（原型 `S.sort=0`）
        setSortDir((s) => ({ ...s, [key]: true }));
        setSortKey(null);
        showToast('已恢复默认排序');
      }
    } else {
      // 首次点击该列 → 激活并按降序排（与原型 `Q[b].p-Q[a].p` 一致）
      setSortKey(key);
      setSortDir((s) => ({ ...s, [key]: true }));
      showToast(key === 'price' ? '按最新价排序' : '按涨跌幅排序');
    }
  };

  /**
   * ⚠️ 用户需求 12：管理自选（置顶 / 删除）已独立成二级页
   *    （`ManageWatchlistScreen`，对应原型 `openManage()` 的 `push()`），
   *    故此处不再保留行内「置顶 / 删除」按钮。
   */

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      {/**
       * ⚠️ **不要**在 `Header` 外面再加 `paddingTop: insets.top` ——
       *    留白已由 `Header` 内部的渐变容器承载（渐变铺到屏幕顶边）。
       *    若在外面加，状态栏那一条会露出 `colors.bg`（灰），
       *    在渐变头部上方形成一条**灰色断层**。
       */}
      <Header
        title="自选"
        subtitle="WATCHLIST"
        right={
          <>
            <HeaderIcon onPress={cycleTheme} accessibilityLabel="切换主题">
              <Palette size={22} color={headerFg} />
            </HeaderIcon>
            <HeaderIcon onPress={() => navigation.navigate('Search')} accessibilityLabel="搜索">
              <Search size={22} color={headerFg} />
            </HeaderIcon>
            <MailButton
              color={headerFg}
              onPress={() => navigation.navigate('Messages')}
            />
          </>
        }
        bottom={
          <>
            {/* 原型 `.hd` 内依次为 `.tabs` 与 `.ticker`（index.html:1000） */}
            <TabBar
              tabs={TABS}
              value={tab}
              onChange={setTab}
              more={
                <MoreButton
                  color={headerFg}
                  onPress={() => navigation.navigate('ChannelManage', { scope: 'watch' })}
                />
              }
            />
            <Ticker
              codes={tickerCodes}
              onPressCode={(code) => navigation.navigate('Detail', { code })}
            />
          </>
        }
      />

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + TABBAR_CONTENT_PADDING }}
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={Platform.OS === 'android'}
      >
        {!logged && (
          <View
            style={[
              st.loginBar,
              {
                backgroundColor: colors.card,
                borderColor: colors.isDark ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.6)',
              },
            ]}
          >
            {/* 原型 `.loginbar` 科技主题渐变底：linear-gradient(90deg,var(--tint),#fff 70%) */}
            <LinearGradient
              colors={
                colors.isDark
                  ? ['#13284D', colors.card]
                  : [colors.tint, colors.card]
              }
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={StyleSheet.absoluteFill}
            />
            <Text style={[st.loginText, { color: colors.t1, fontSize: 13 * fontScale }]}>
              新用户登录查看港美股实时行情
            </Text>
            {/**
             * ⚠️ 用户需求 16：原型 `.btn-o{ background:var(--acg) }` —— 是**渐变**底，
             *    不是纯色。
             *   原型 `components.css` L378：`.btn-o{ background:var(--acg); box-shadow:0 4px 12px var(--glow); border-radius:16px }`
             *   `--acg: linear-gradient(90deg,var(--ac),var(--ac2))`
             *   L493（收敛态）：`.btn-o{ font-size:12.5px; padding:5px 14px }`
             */}
            <ScalePressable
              onPress={() => navigation.navigate('Auth')}
              scale={0.94}
              duration={150}
              style={st.loginBtn}
            >
              <LinearGradient
                colors={[colors.ac, colors.ac2]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={[
                  StyleSheet.absoluteFill,
                  st.loginBtnGrad,
                  /**
                   * 原型 `20261102.html` L378：
                   *   `.btn-o{ background:var(--acg); box-shadow:0 4px 12px var(--glow);
                   *             border-radius:16px }`
                   * ⚠️ 必须用 `boxShadow`（字符串），不能用 legacy `shadow*` ——
                   *    RNW 会把 legacy shadow 追加成多余一层（见 theme/shadows.ts）。
                   */
                  { boxShadow: glowShadowCss(colors.glow, 4, 12) },
                ]}
              />
              <Text style={[st.loginBtnText, { color: '#FFFFFF', fontSize: 12.5 * fontScale }]}>
                去登录
              </Text>
            </ScalePressable>
          </View>
        )}

        {/**
         * ⚠️⚠️ **2026-11-29 用户要求** —— **休市日提示横幅已从所有市场移除**。
         *
         * 原来这里渲染 `<HolidayBanner notice={holidayNotice} />`
         * （文案：「今日 A 股休市 · 展示的是 11 月 27 日收盘快照 · 下次交易 11 月 30 日」）
         * ⇒ 用户要求「这个提示全部市场去掉」⇒ **整块删除**。
         *
         * ⚠️ 组件 `src/components/HolidayBanner.tsx` / Hook `src/hooks/useMarketHoliday.ts`
         *   / 工具 `src/utils/marketHoliday.ts` **已一并删除**（全项目零引用）。
         */}

        {/* 指数概览 —— 原型 `.pager` + `.dots`（按市场分页，滑动同步指示点） */}
        <Block style={st.pagerBlock}>
          <PagerTabs
            items={pagerMkts.map((m) => ({
              key: m,
              title: MK_TITLE[m],
              status: mktStatus(m),
              /** ⚠️ **纯后端** —— 指数概览用后端 `GET /market/indices` 清单 */
              codes: idxByMkt[m].slice(0, 3),
            }))}
            onPressCode={(code) => navigation.navigate('Detail', { code })}
          />
        </Block>

        {/* 列表工具栏 —— 原型 `.lbar`（index.html:1202）
            .lbar { display:flex; align-items:center; padding:0 16px; height:44px; margin-top:12px }
            .lbar .ic { display:flex; gap:18px; align-items:center }  svg 21×21
            .lbar .sep { width:1px; height:20px }
            .lbar .cols { margin-left:auto; display:flex; gap:22px; font-size:12.5px }
            .lbar .cols span:after { 三角箭头，rotate(135deg) 表示降序 } */}
        <View
          style={[
            st.lbar,
            {
              backgroundColor: colors.card,
              // 原型 `.lbar { border:1px solid rgba(255,255,255,.6) }`，暗夜主题 `rgba(255,255,255,.05)`
              borderColor: colors.isDark ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.6)',
              boxShadow: cardShadowCss(colors.isDark),
            },
          ]}
        >
          <View style={st.lbarIcons}>
            <ScalePressable
              onPress={() => {
                setSpark((v) => !v);
                showToast(spark ? '已关闭走势模式' : '已开启走势模式');
              }}
              scale={0.85}
              duration={150}
              hitSlop={8}
              style={st.lbarBtn}
            >
              <Trend size={21} color={spark ? colors.ac : colors.t3} />
            </ScalePressable>
            <View style={[st.sep, { backgroundColor: colors.line }]} />
            <ScalePressable
              onPress={() => navigation.navigate('Landscape')}
              scale={0.85}
              duration={150}
              hitSlop={8}
              style={st.lbarBtn}
            >
              <Phone size={21} color={colors.t3} />
            </ScalePressable>
            <View style={[st.sep, { backgroundColor: colors.line }]} />
            <ScalePressable
              onPress={() => {
                if (watchlist.length === 0) {
                  showToast('暂无自选，请先添加');
                  return;
                }
                /**
                 * ⚠️ 用户需求 12：点击「管理自选」齿轮应弹出**管理自选页面**。
                 * 原型 `openManage()` 是 `push()` 一个二级页（`.nav` 标题「管理自选」），
                 * 不是原地切换管理模式 ⇒ 这里跳转到独立路由。
                 */
                navigation.navigate('ManageWatchlist');
              }}
              scale={0.85}
              duration={150}
              hitSlop={8}
              style={st.lbarBtn}
            >
              <Gear size={21} color={colors.t3} />
            </ScalePressable>
          </View>

          <View style={st.cols}>
            {(
              [
                { key: 'price' as const, label: '最新价' },
                { key: 'pct' as const, label: '涨跌幅' },
              ]
            ).map((c) => {
              const active = sortKey === c.key;
              return (
                <ScalePressable
                  key={c.key}
                  onPress={() => toggleSort(c.key)}
                  scale={0.92}
                  duration={120}
                  hitSlop={8}
                  /**
                   * ⚠️ 用户需求 11：排序图标必须与文字**同一行**。
                   * 原型 `.lbar .cols span:after` 是 `display:inline-block` 的伪元素，
                   * 与文字同行；这里用 `flexDirection:'row'` + `alignItems:'center'` 等价实现。
                   */
                  style={st.sortItem}
                >
                  <Text
                    style={{
                      color: active ? colors.ac : colors.t3,
                      fontSize: 12.5 * fontScale,
                    }}
                  >
                    {c.label}
                  </Text>
                  <SortArrow active={active} desc={sortDir[c.key]} />
                </ScalePressable>
              );
            })}
          </View>
        </View>

        {/* 自选列表 —— 原型 `index.html:1204-1212`：`.srow` 直接平铺在 `.scroll` 上，
            不包裹在 `.blk` 卡片内（`.blk` 仅用于上方的指数分页器），
            因此这里不用 Block，避免多出一层圆角边框。 */}
        {visible.length === 0 ? (
          <EmptyState
            text="添加自选，实时查看行情"
            action="添加自选"
            onAction={() => navigation.navigate('Search', { market: LABEL_TO_MKT[tab] })}
            illustration={<自选空状态 size={130} />}
          />
        ) : (
          <View style={st.groupBlock}>
            {sortedCodes.map((code, i) => (
              <StockRow
                key={code}
                code={code}
                first={i === 0}
                showSpark={spark}
                onPress={() => navigation.navigate('Detail', { code })}
              />
            ))}
          </View>
        )}

        {/* 原型：列表底部「添加自选」描边按钮（`.btn-line`） */}
        {visible.length > 0 ? (
          <View style={st.btnLineWrap}>
            <ScalePressable
              onPress={() => navigation.navigate('Search', { market: LABEL_TO_MKT[tab] })}
              scale={0.96}
              duration={120}
              style={[st.btnLine, { borderColor: colors.ac }]}
            >
              <View style={[st.btnLineIcon, { backgroundColor: colors.ac }]}>
                <Text style={st.btnLineIconText}>+</Text>
              </View>
              <Text style={[st.btnLineText, { color: colors.ac }]}>添加自选</Text>
            </ScalePressable>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  /**
   * 头部图标间距由 `Header` 内部的 `.hd-icons { gap:16px }` 容器负责，
   * 页面层不再包裹额外容器（否则 gap 会被抵消，图标会挤在一起）。
   */
  scroll: { flex: 1 },
  lbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    height: 44,
    marginTop: 12,
    /**
     * 原型 `.lbar` 在 `@media (max-width:480px)` 下也是左右 8px
     * （`20261102.html` L87505 同一选择器组含 `.lbar`）。
     */
    marginHorizontal: 8,
    borderRadius: 16,
    borderWidth: 1,
    /**
     * ⚠️ **不要**用 legacy `shadow*` / `elevation` ——
     *    Android 上 `elevation` 会渲染成系统黑色阴影（用户实测反馈）。
     *    阴影由调用方注入 `boxShadow: cardShadowCss(colors.isDark)`。
     */
  },
  /**
   * 自选分组区块 —— 原型 `.srow` 平铺在 `.scroll` 上（不加卡片外框），
   * `.srow` 自带 `padding:10px 14px`，故此处不加横向内边距。
   */
  groupBlock: {
    marginTop: 12,
  },
  lbarIcons: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  lbarBtn: { width: 24, alignItems: 'center' },
  sep: { width: 1, height: 20 },
  cols: { flexDirection: 'row', gap: 22, alignItems: 'center' },
  /** 排序项：图标与文字同行（原型 `.cols span:after` 是 inline-block） */
  sortItem: { flexDirection: 'row', alignItems: 'center' },
  /**
   * 排序三角箭头容器
   * ⚠️ 原型用 CSS border 三角 + `rotate(135deg)`，旋转后是**歪的**角。
   *    改为 SVG 三角（顶点明确朝上/朝下），容器只负责布局 + 翻转动画。
   */
  sortArrow: {
    width: 9,
    height: 6,
    marginLeft: 3,
  },
  loginBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginTop: 12,
    marginHorizontal: 12,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
  },
  loginText: { fontSize: 13 },
  /**
   * 原型 `.btn-o{ background:var(--acg); box-shadow:0 4px 12px var(--glow); border-radius:16px }`
   * L493（收敛态）：`.btn-o{ font-size:12.5px; padding:5px 14px }`
   */
  loginBtn: {
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 16,
    overflow: 'hidden',
  },
  /** 渐变底（`--acg`）铺满按钮 */
  loginBtnGrad: { borderRadius: 16 },
  loginBtnText: { fontWeight: '500' },
  icardsScroll: { paddingHorizontal: 12, paddingBottom: 10 },
  pagerBlock: { paddingHorizontal: 0, overflow: 'hidden' },
  /**
   * 原型 `.icards`（手机宽度 ≤480px）：`padding:0 8px 10px`
   */
  pagerCards: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 8,
    paddingBottom: 10,
  },
  illWrap: { alignItems: 'center', paddingTop: 44, paddingBottom: 60 },
  btnLineWrap: { alignItems: 'center', paddingVertical: 20 },
  btnLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    /** 原型 `components.css` L394：`.btn-line{ border-color:var(--ac); color:var(--ac); border-radius:24px }` */
    borderRadius: 24,
    paddingHorizontal: 40,
    paddingVertical: 8,
  },
  btnLineIcon: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnLineIconText: { color: '#FFFFFF', fontSize: 14, lineHeight: 16, fontWeight: '700' },
  btnLineText: { fontSize: 16, fontWeight: '500' },
  rowWrap: { flexDirection: 'row', alignItems: 'center' },
  sparkWrap: { paddingRight: 12 },
  mgBtn: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 14,
    borderWidth: 1,
    marginRight: 8,
  },
});
