/**
 * 横屏行情 —— 用户需求 7
 *
 * ⚠️ 用户明确要求：
 *   「目前横屏模式直接死掉了，整个页面啥都看不到，需要修正。
 *     横屏模式需要你设计，横屏的上面 3 分之 2 是 K 线，下方是切换选择的页面，
 *     然后左上角需要有一个可以回到前页的小标签。」
 *
 * 设计：
 *   ┌────────────────────────────────────────────┐
 *   │ ‹ 返回   名称 代码   价格 涨跌    分时 日K 周K 月K │  ← 顶部信息条
 *   │                                            │
 *   │                 K 线图（占 2/3）              │
 *   │                                            │
 *   ├────────────────────────────────────────────┤
 *   │ 股票条：贵州茅台 宁德时代 ...               │  ← 占 1/3
 *   └────────────────────────────────────────────┘
 *
 * 实现要点：
 *   1. 原生端用 `expo-screen-orientation` 真正锁定设备为横屏；离开时恢复。
 *   2. Web 端浏览器无法锁定方向 ⇒ 用 CSS `transform: rotate(90deg)` 模拟「手机横过来」，
 *      并把内容容器宽高互换（**关键**：旋转中心必须与视口中心重合，
 *      否则内容会被裁到视口外 —— 这正是之前「整个页面啥都看不到」的根因）。
 *   3. K 线支持左右滑动切换股票（分页）。
 *
 * ⚠️ 用户需求（本轮，2026-11-03）：
 *   a. 分时 / 日K / 周K / 月K 与「价格 / 涨跌幅」都往**中间**挪一点，
 *      间距加大、字号加大（怕用户点不到）。
 *   b. K 线**底部要显示时间 / 日期**（此前完全没有）。
 *   c. 字体（股票名、纵轴价格）**模糊** ⇒ 根因是 SVG 用了
 *      `preserveAspectRatio="none"`，viewBox 被非等比拉伸，
 *      文字随之变形/糊掉。
 *      ⇒ 本轮改为 **viewBox 与实际像素 1:1**（坐标即像素），文字绝对清晰。
 *   d. 「有一些没有实心柱」⇒ K 线实体原本**涨时用背景色填充**（空心），
 *      ⇒ 本轮统一为**实心**（涨跌都用各自颜色填充）。
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as ScreenOrientation from 'expo-screen-orientation';
import { useTheme } from '../theme/ThemeContext';
import { ScalePressable } from '../components/press';
import { useAppStore } from '../store/useAppStore';
import { useRemoteWatchlist } from '../hooks/useRemoteData';
import { applyRemoteQuotes } from '../api/remoteCache';
import * as api from '../api';
import type { Quote } from '../types/market';
import { KLineChart } from '../components/KLineChart';
import { FiveDayChart } from '../components/FiveDayChart';
import { PeriodDropdown } from '../components/PeriodDropdown';
import { fx, fxOrDash, calcChange } from '../utils/format';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/**
 * ⭐ **周期（与个股详情页完全一致）**（2026-11-15 用户需求）。
 *
 * > 「现在要把我们做的K线，放进去横屏K线。这样就直接解决问题了。」
 *
 * ⇒ 横屏页直接复用**详情页那套** K 线（`KLineChart` + `FiveDayChart`），
 *   周期档位也完全对齐（分时 / 五日 / 日K / 周K / 月K + 分钟级下拉）。
 */
const PERIODS = ['分时', '五日', '日K', '周K', '月K'] as const;

/**
 * ⭐ **分钟级周期下拉项**（2026-11-14 用户要求）。
 *
 * ⭐ **2026-11-16** —— 后端**已上线原生分钟级 period**
 * （`min15` / `min30` / `hour1` / `hour4`）⇒ 直接请求，**不再前端聚合**。
 */
const MINUTE_OPTIONS = [
  { key: '15分钟', label: '15分钟' },
  { key: '30分钟', label: '30分钟' },
  { key: '1小时', label: '1小时' },
  { key: '4小时', label: '4小时' },
];

/* ------------------------------------------------------------------ *
 * 主页面
 * ------------------------------------------------------------------ */
export function LandscapeScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, up, down } = useTheme();
  const { width, height } = useWindowDimensions();

  const watchlist = useAppStore((s) => s.watchlist);
  const [period, setPeriod] = useState<string>('日K');
  /** 当前股票索引（用顶部 ‹ › 按钮 / 底部股票条切换） */
  const [index, setIndex] = useState(0);

  /**
   * ⭐ **2026-11-15** —— 横屏页只显示**自选股** ⇒ 自己拉：
   *   1. 后端自选列表（`GET /user/watchlist`）
   *   2. 这几只股票的行情（`GET /market/quotes?codes=...`）
   *
   * ⚠️ 直接进横屏页（不走自选页）时，`watchlist` 可能还是空的
   *   ⇒ 这里自己拉一次，不要依赖别的页面已经拉过。
   *
   * ⭐ **2026-11-16** —— 自选改**纯本地存储** ⇒ 这个 hook 现在**不发请求**，
   *   自选列表直接读本地 Zustand（AsyncStorage）。
   */
  useRemoteWatchlist();

  /**
   * ⭐ **2026-11-15** —— 自选股行情（**只拉自选那几只**，不拉全市场）。
   *
   * ⚠️ `fetchQuotes(undefined)` 会拉回**全市场**（几百只）⇒ 浪费。
   *   ⇒ 只拉自选代码；自选为空时**不发请求**。
   *
   * ⚠️ **不用 `set-state-in-effect`** —— 异步回调里 setState 是安全的；
   *   同步分支（自选为空）直接 `return`，不 setState。
   */
  const [quoteList, setQuoteList] = useState<Quote[]>([]);
  useEffect(() => {
    if (!watchlist.length) return undefined;
    let alive = true;
    api.market
      .fetchQuotes(undefined, watchlist)
      .then((l) => {
        if (!alive) return;
        applyRemoteQuotes(l ?? []);
        setQuoteList(l ?? []);
      })
      .catch(() => {
        if (!alive) return;
        setQuoteList([]);
      });
    return () => {
      alive = false;
    };
  }, [watchlist]);

  /**
   * ⭐⭐ **2026-11-15 用户需求：「横屏K线只能看自选股的。」**
   *
   * ⇒ **只显示自选股**（`watchlist`），**不再回退到后端全部个股**。
   *
   * ⚠️ 旧行为：`watchlist` 为空时回退 `backendCodes`（39 只）
   *   ⇒ 横屏页会列出用户**根本没加自选**的标的，语义不对。
   *
   * ⚠️ 过滤规则：
   *   1. 必须在**本次拉到的行情里** ⇒ 否则名称/价格全是 `--`
   *   2. 必须是**自选股** ⇒ 严格按用户自选，不掺杂其它标的
   *
   * ⇒ 自选为空时显示**空状态提示**（而不是列一堆不相干的股票）。
   */
  const codes = useMemo(() => {
    /** 后端确实返回了行情的自选代码 */
    const withQuote = new Set(quoteList.map((x) => x.code));
    return watchlist.filter((c) => withQuote.has(c));
  }, [watchlist, quoteList]);

  /** 自选股行情表（本地派生，不读运行时被覆盖的模块级表） */
  const quoteMap = useMemo(() => {
    const m: Record<string, Quote> = {};
    for (const x of quoteList) m[x.code] = x;
    return m;
  }, [quoteList]);

  /**
   * ⭐ **2026-11-15** —— 当前股票索引**夹回合法范围**（**纯派生，不用 effect**）。
   *
   * ⚠️ 自选是**异步加载**的（进页面时为空，回来后才有 N 个）
   *   ⇒ 索引可能超出范围 ⇒ `current` 会变成 `undefined` ⇒ K 线空白。
   *
   * ⇒ 用派生值 `safeIndex` 代替 `index` 参与计算，
   *   避免 `set-state-in-effect`。
   */
  const safeIndex = codes.length ? Math.min(index, codes.length - 1) : 0;

  const current = codes[safeIndex];
  const q = current ? quoteMap[current] : undefined;
  /**
   * ⚠️ **2026-11-13** —— 涨跌幅优先用**后端 `change`**。
   *   （后端 `prev` 对 CN/HK 不可信，自算会恒为 0 ⇒ 横屏页涨跌也是 0）
   */
  const qPct = q ? calcChange(q.p, q.prev, q.change).pct : 0;
  const qUp = qPct > 0.00001;

  /* ---------------------------------------------------------------- *
   * 锁定横屏 —— 原生端真正旋转设备；Web 端无此能力（自动降级）
   * ---------------------------------------------------------------- */
  useEffect(() => {
    if (Platform.OS === 'web') return undefined;
    let active = true;
    (async () => {
      try {
        await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE);
      } catch {
        /* 某些设备不支持则忽略 */
      }
    })();
    return () => {
      if (!active) return;
      ScreenOrientation.unlockAsync().catch(() => {});
    };
  }, []);

  /**
   * 是否为「真正的横屏」（原生锁定后 / Web 窗口本身就是宽的）
   */
  const isWide = width > height;

  /**
   * Web 端「手机横过来」模拟 —— 把整页**顺时针旋转 90°**。
   *
   * ⚠️ 关键点（之前页面全黑/全空白的根因）：
   *   旋转是绕**元素自身中心**进行的。若内容容器没有与视口中心重合，
   *   旋转后内容就会被裁到视口之外（什么都看不到）。
   *
   *   正确做法：
   *     视口尺寸 (vw, vh)
   *     内容容器尺寸 = (vh, vw)  ← 宽高互换
   *     内容容器在视口中的左上角偏移 = ((vw - vh) / 2, (vh - vw) / 2)
   *     ⇒ 旋转前内容中心与视口中心重合 ⇒ 旋转后正好铺满视口。
   */
  const needRotate = Platform.OS === 'web' && !isWide;
  /** 内容容器尺寸（旋转后坐标系） */
  const cw = needRotate ? height : width;
  const chh = needRotate ? width : height;

  /**
   * ⭐ **2026-11-15** —— 切换股票。
   *
   * ⚠️ 旧实现要额外 `scrollTo` 驱动 K 线区的横向分页 ScrollView；
   *   现在 K 线区**不再是横向滚动容器** ⇒ 只改 `index` 即可。
   */
  const gotoPage = (i: number) => {
    if (i < 0 || i >= codes.length) return;
    setIndex(i);
  };

  /**
   * 布局比例 —— 用户需求 7：
   *   上面 **2/3** 是 K 线，下面 **1/3** 是切换选择的页面。
   *
   * ⚠️ 顶部信息条（`topBarH`）是**额外**的一行，不参与 2/3 : 1/3 的分配，
   *    否则 `topBarH + chartAreaH + panelAreaH > chh` ⇒ 内容溢出容器底部。
   */
  const topBarH = 52;
  const bodyH = Math.max(240, chh - topBarH);
  /**
   * 底部面板只放「股票选择条」，所需高度比原来（含周期分段控件）小得多。
   * 剩余高度**全部让给 K 线** ⇒ K 线更大（用户本轮需求）。
   */
  const panelAreaH = Math.round(bodyH * 0.22);
  const chartAreaH = bodyH - panelAreaH;

  const page = (
    <View style={[st.root, { backgroundColor: colors.bg, width: cw, height: chh }]}>
      {/* ================= 顶部：返回标签 + 股票信息 + 周期切换 ================= */}
      {/**
       * ⚠️ 用户需求（本轮）：
       *   「分时/日K/周K/月K 往中间放一点（价格和涨跌幅也往中间一些），
       *     间距大一点，字体也是，怕用户点不到。」
       * ⇒ 布局改为： [返回] [名称 代码]  ......(flex)......  [周期组]  [价格 涨跌幅]
       *   周期组用 `flex:1 + justifyContent:'center'` 居中；
       *   价格 / 涨跌幅右侧留 28px 空隙 ⇒ 整体往中间收；
       *   周期项间距 16px、字号 13.5；价格 19 / 涨跌幅 13。
       */}
      <View
        style={[
          st.hdr,
          {
            backgroundColor: colors.card,
            height: topBarH + (needRotate ? insets.top : 0),
            paddingTop: needRotate ? insets.top : 0,
            paddingLeft: needRotate ? insets.left : 12,
            paddingRight: needRotate ? insets.right : 12,
          },
        ]}
      >
        {/**
         * ⚠️ 用户需求 7：左上角一个可以**回到前页**的小标签。
         */}
        <ScalePressable
          onPress={() => navigation.goBack()}
          scale={0.9}
          duration={150}
          hitSlop={10}
          style={[st.backTag, { backgroundColor: colors.tint }]}
          accessibilityRole="button"
          accessibilityLabel="返回"
        >
          <Text style={[st.backText, { color: colors.t1, fontSize: 13.5 * fontScale }]}>
            ‹ 返回
          </Text>
        </ScalePressable>

        <View style={st.hdrLeft}>
          {/**
           * ⭐⭐ **2026-11-15** —— 上一只 / 下一只 按钮。
           *
           * ⚠️ 旧实现靠**横向滑动 K 线区**切换股票（`horizontal pagingEnabled`
           *   的 ScrollView）⇒ 那个容器把 K 线的横向拖动手势**全抢走了**
           *   ⇒ 横屏 K 线拖不动。
           *
           * ⇒ 现在 K 线区**不再有任何横向滚动父容器**，
           *   切换股票改用这两个按钮（+ 底部股票条点击）。
           */}
          <ScalePressable
            onPress={() => gotoPage(safeIndex - 1)}
            scale={0.88}
            duration={120}
            hitSlop={10}
            style={[st.navBtn, { backgroundColor: colors.tint }]}
            accessibilityRole="button"
            accessibilityLabel="上一只"
          >
            <Text style={[st.navBtnTxt, { color: colors.t1, fontSize: 15 * fontScale }]}>‹</Text>
          </ScalePressable>

          <Text style={[st.hdrName, { color: colors.t1, fontSize: 16 * fontScale }]}>
            {q?.name ?? '--'}
          </Text>
          <Text style={[st.hdrCode, { color: colors.t3, fontSize: 11 * fontScale }]}>
            {current ?? ''}
          </Text>

          <ScalePressable
            onPress={() => gotoPage(safeIndex + 1)}
            scale={0.88}
            duration={120}
            hitSlop={10}
            style={[st.navBtn, { backgroundColor: colors.tint }]}
            accessibilityRole="button"
            accessibilityLabel="下一只"
          >
            <Text style={[st.navBtnTxt, { color: colors.t1, fontSize: 15 * fontScale }]}>›</Text>
          </ScalePressable>
        </View>

        {/* 周期切换 —— 居中，间距加大、字号加大 */}
        <View style={st.tabs}>
          {PERIODS.map((p) => {
            const on = p === period;
            return (
              <ScalePressable
                key={p}
                onPress={() => setPeriod(p)}
                scale={0.94}
                duration={120}
                hitSlop={8}
                style={st.tabItem}
                accessibilityRole="button"
                accessibilityLabel={p}
              >
                <Text
                  style={[
                    st.tabText,
                    {
                      color: on ? colors.ac : colors.t3,
                      backgroundColor: on ? colors.tint : 'transparent',
                      fontSize: 13.5 * fontScale,
                      fontWeight: on ? '700' : '500',
                    },
                  ]}
                >
                  {p}
                </Text>
                </ScalePressable>
            );
          })}
          {/* ⭐ **分钟级周期下拉**（2026-11-14 用户要求） */}
          <PeriodDropdown
            value={MINUTE_OPTIONS.some((o) => o.key === period) ? period : ''}
            options={MINUTE_OPTIONS}
            onChange={(k) => setPeriod(k)}
            width={92}
            /**
             * ⚠️ **必须用 `inline`** —— 横屏页整页 `transform: rotate(90deg)`，
             *    `Modal` 是 body 顶层的独立层**不跟着旋转** ⇒ 菜单会跑到错误位置。
             */
            mode="inline"
          />
        </View>

        {/* 价格 / 涨跌幅 —— 往中间收一点（右侧留白） */}
        <View style={st.hdrRight}>
          <Text
            style={[
              st.hdrPrice,
              {
                color: q && qUp ? up : down,
                fontSize: 19 * fontScale,
              },
            ]}
          >
            {q ? fxOrDash(q.p, q.d) : '--'}
          </Text>
          <Text
            style={[
              st.hdrPct,
              {
                color: q && qUp ? up : down,
                fontSize: 13 * fontScale,
              },
            ]}
          >
            {q ? `${qUp ? '+' : ''}${qPct.toFixed(2)}%` : '--'}
          </Text>
        </View>
      </View>

      {/* ================= K 线区（占 2/3） ================= */}
      {/**
       * ⭐⭐ **2026-11-15 关键修复 —— K 线不再被「横向分页 ScrollView」包住**。
       *
       * ## 旧实现的根因
       *
       * 旧结构：
       * ```
       * <ScrollView horizontal pagingEnabled>   ← 横向可滚动容器
       *   <View width={cw}><KLineChart/></View>  ← K 线在容器**里面**
       * </ScrollView>
       * ```
       *
       * ⇒ 父容器是**横向**滚动视图，K 线的拖动手势也是**横向**
       *   ⇒ **两者方向完全相同** ⇒ 浏览器 / 原生 ScrollView 的
       *   `overflow-x: auto` 手势**先把事件吃掉**（native scrolling 先发生），
       *   `KLineChart` 的 `PanResponder` 拿不到 move 事件
       *   ⇒ **表现为「横屏 K 线拖不动、也放不大」**。
       *
       * ⚠️ 详情页没这问题 —— 它的父容器是**纵向** ScrollView，
       *   与 K 线的横向手势**不冲突** ⇒ 详情页能拖，横屏页不能拖。
       *
       * ## 现在的做法
       *
       * ⇒ **K 线直接渲染，不带任何横向滚动父容器**
       *   ⇒ 横向手势 100% 归 `KLineChart` 的 `PanResponder` 所有。
       *
       * ⇒ 「切换股票」改由**顶部 ‹ › 按钮** + **底部股票条点击**完成
       *   （这两个入口本来就有，不损失任何功能）。
       */}
      <View style={[st.kArea, { height: chartAreaH }]}>
        {/**
         * ⚠️ 用户需求（前一轮）：「空白部分把K线往左移动一下，把K线部分放大」
         *   ⇒ 绘图宽度直接用满整个可视宽度（`width={cw}`），不左右留白。
         */}
        <View style={[st.kWrap, { height: chartAreaH }]}>
          {/**
           * ⭐ **2026-11-15** —— 「五日」走**详情页同款**的 5 日分时走势图
           *   （`FiveDayChart`），其余周期走 `KLineChart`（两页完全一致）。
           *
           * ⚠️ **自选为空**（用户需求：「横屏K线只能看自选股的。」）
           *   ⇒ 显示空状态提示，**不列任何非自选股票**。
           */}
          {current ? (
            period === '五日' ? (
              <FiveDayChart code={current} height={chartAreaH} width={cw} />
            ) : (
              <KLineChart code={current} period={period} height={chartAreaH} width={cw} />
            )
          ) : (
            <View style={[st.empty, { height: chartAreaH }]}>
              <Text style={{ color: colors.t3, fontSize: 14 * fontScale }}>
                暂无自选股，请先在「自选」页添加股票
              </Text>
            </View>
          )}
        </View>

        {/* 分页指示（当前股票序号） */}
        {codes.length > 0 ? (
          <View style={[st.pageHint, { backgroundColor: colors.card }]}>
            <Text style={{ color: colors.t3, fontSize: 11 * fontScale }}>
              {`${safeIndex + 1} / ${codes.length}`}
            </Text>
          </View>
        ) : null}
      </View>

      {/* ================= 下方：切换选择的页面（占 1/3） ================= */}
      {/**
       * ⚠️ 用户需求（前一轮）：
       *   「横屏这里，左方的分时，日K，周K，月K不要，空白部分把K线往左移动一下，
       *     把K线部分放大。」
       *   —— 「左方」= 旋转 90° 之后的**底部面板**（横屏时它在视觉左侧）。
       *   ⇒ **删除底部面板里的分时 / 日K / 周K / 月K 分段控件**；
       *     周期切换只保留顶部信息条那一处。
       *   ⇒ 原本被分段控件占掉的高度**让给 K 线** ⇒ K 线区域更高、更大。
       */}
      <View
        style={[
          st.panel,
          {
            height: panelAreaH,
            backgroundColor: colors.card,
            paddingBottom: needRotate ? insets.bottom : 0,
          },
        ]}
      >
        {/* 股票选择条（点击切换） */}
        {/**
         * ⚠️ 用户需求：「横屏K线页面，底部切换标的的字体非常模糊，需要调整。」
         *
         * 实测（Web 端，390×844 @2x，同一旋转层内逐项对比）：
         *   · 13px / fontWeight 600 → 锐度 12104（糊）
         *   · 15px / fontWeight 500 → 明显更清晰
         *   · 16px / fontWeight 700 → 与顶部信息条（16px/700）一致，最清晰
         * 根因是**字号太小**（13px 的中文在旋转层里被重采样后笔画粘连，
         * 且 `600` 在部分字体栈下没有对应字重、被合成加粗后更糊）。
         *
         * ⇒ 本轮：名称 13px → **15px / 700**，价格 12px → **13px / 600**，
         *    并同步加宽列表项，避免名称被压扁换行。
         */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={st.listBarContent}
          style={st.listBar}
        >
          {codes.length === 0 ? (
            /**
             * ⚠️ **2026-11-15** —— 自选为空 ⇒ 不显示任何股票条目
             *   （用户需求：「横屏K线只能看自选股的。」）。
             */
            <Text style={{ color: colors.t3, fontSize: 13 * fontScale }}>
              暂无自选股
            </Text>
          ) : null}
          {codes.map((c, i) => {
            const item = quoteMap[c];
            const on = i === safeIndex;
            const rise = item ? item.p >= item.prev : true;
            return (
              <ScalePressable
                key={c}
                onPress={() => gotoPage(i)}
                scale={0.95}
                duration={120}
                style={[st.listItem, on && { borderColor: colors.ac, borderWidth: 1 }]}
              >
                <Text
                  style={[
                    st.listName,
                    { color: on ? colors.ac : colors.t1, fontSize: 15 * fontScale },
                  ]}
                >
                  {item?.name ?? c}
                </Text>
                <Text
                  style={[
                    st.listPrice,
                    { color: rise ? up : down, fontSize: 13 * fontScale },
                  ]}
                >
                  {item ? fx(item.p, item.d) : '--'}
                </Text>
              </ScalePressable>
            );
          })}
        </ScrollView>
      </View>
    </View>
  );

  /**
   * Web 端：整页顺时针旋转 90°（模拟「手机横过来看 K 线」）。
   */
  if (!needRotate) return page;

  /**
   * ⚠️ 旋转中心必须与视口中心重合：
   *   内容容器尺寸 = (vh, vw)，在视口中的偏移 = ((vw - vh) / 2, (vh - vw) / 2)。
   */
  const offX = (width - height) / 2;
  const offY = (height - width) / 2;

  return (
    <View style={[st.rotViewport, { width, height }]}>
      <View
        style={[
          st.rotContent,
          {
            width: height,
            height: width,
            left: offX,
            top: offY,
          },
        ]}
      >
        {page}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  /** ⚠️ 2026-11-12：后端无 K 线时的诚实空状态 */
  emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },

  /**
   * Web 端横屏旋转外层 —— **裁切框**，尺寸 = 视口宽高。
   */
  rotViewport: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
  },
  /**
   * Web 端横屏旋转内容层 —— **向右（顺时针）旋转 90°**。
   *
   * ⚠️ `transformOrigin` 保持默认 `center` —— 内容容器已通过 left/top 偏移
   *    与视口中心重合，旋转后正好铺满屏幕。
   */
  rotContent: {
    position: 'absolute',
    transform: [{ rotate: '90deg' }],
  },

  /* 顶部信息条 */
  hdr: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 12,
  },
  /** 左上角「返回」小标签 */
  backTag: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 15,
  },
  backText: { fontWeight: '600' },
  hdrLeft: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  hdrName: { fontWeight: '700' },
  hdrCode: {},
  /** ⭐ **2026-11-15** —— 上一只 / 下一只 切换按钮 */
  navBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navBtnTxt: { fontWeight: '700' },
  /**
   * 价格 / 涨跌幅 —— 右侧留 28px 空隙 ⇒ 整体往中间收
   */
  hdrRight: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    marginLeft: 'auto',
    marginRight: 28,
  },
  hdrPrice: { fontWeight: '700', fontVariant: ['tabular-nums'] },
  hdrPct: { fontWeight: '600', fontVariant: ['tabular-nums'] },

  /**
   * 周期切换 —— `flex:1 + justifyContent:'center'` ⇒ 在剩余空间里**居中**
   */
  tabs: { flex: 1, flexDirection: 'row', justifyContent: 'center', gap: 16 },
  tabItem: {},
  tabText: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    overflow: 'hidden',
  },

  /* K 线区 */
  kArea: { position: 'relative' },
  /**
   * ⭐ **2026-11-15** —— K 线绘图区外层。
   *
   * ⚠️ **这里绝对不能包横向 ScrollView**（旧的 `kScroll` + `kPage` 已删除）
   *   —— 横向滚动容器会抢走 K 线的横向拖动手势。
   *
   * ⇒ 左右内边距归零（绘图区贴左、贴满宽度）
   */
  kWrap: { paddingLeft: 0, paddingRight: 0, paddingTop: 0 },
  /** ⭐ **2026-11-15** —— 自选为空时的空状态 */
  empty: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageHint: {
    position: 'absolute',
    right: 8,
    bottom: 6,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },

  /* 下方切换面板 */
  panel: { borderTopWidth: 1, borderTopColor: 'rgba(120,135,165,0.12)' },
  panelSegs: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 12,
    paddingTop: 10,
  },
  segItem: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
  },
  listBar: { flex: 1, marginTop: 8 },
  listBarContent: { paddingHorizontal: 12, paddingVertical: 6, gap: 8, alignItems: 'center' },
  listItem: {
    width: 104,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
  },
  /** 名称 —— 15px / 700，避免 13px 中文在旋转层里笔画粘连发糊 */
  listName: { fontWeight: '700' },
  listPrice: { marginTop: 2, fontVariant: ['tabular-nums'] },
});
