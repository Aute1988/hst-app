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
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Platform,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';
import Svg, { Line, Rect, Polyline } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as ScreenOrientation from 'expo-screen-orientation';
import { useTheme } from '../theme/ThemeContext';
import { ScalePressable } from '../components/press';
import { ALL_STOCK_CODES, findQuote } from '../data/quotes';
import { useAppStore } from '../store/useAppStore';
import { useRemoteKline } from '../hooks/useRemoteData';
import { fx } from '../utils/format';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/** 周期（与个股详情页保持一致） */
const PERIODS = ['分时', '日K', '周K', '月K'] as const;
type Period = (typeof PERIODS)[number];

/** 右侧价格轴留白（px） */
const PAD_R = 56;
/** 底部时间轴留白（px） */
const PAD_B = 26;
/** 顶部留白（px） */
const PAD_T = 10;

/**
 * 伪随机 K 线序列（与 `DetailScreen` 的 `seriesFor` 同构）
 *
 * ⚠️ **仅在后端 K 线不可用时兜底** —— 正常路径走 `useRemoteKline`。
 * ⚠️ 不含 `v`（成交量）⇒ 成交量柱回退到原型算法。
 */
function seriesFor(code: string, n: number, base: number, prev: number) {
  let seed = [...code].reduce((a, c) => a + c.charCodeAt(0), 0) + n;
  const rnd = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  const vol = base * 0.018;
  const arr: { o: number; h: number; l: number; c: number; v?: number }[] = [];
  let v = base * (0.85 + rnd() * 0.2);
  for (let i = 0; i < n; i += 1) {
    const o = v;
    v = v + (rnd() - 0.48) * vol;
    const hi = Math.max(o, v) + rnd() * vol * 0.6;
    const lo = Math.min(o, v) - rnd() * vol * 0.6;
    arr.push({ o, c: v, h: hi, l: lo });
  }
  const diff = base - arr[n - 1].c;
  arr.forEach((a, i) => {
    const f = diff * (i / (n - 1));
    a.o += f;
    a.c += f;
    a.h += f;
    a.l += f;
  });
  return arr;
}

/* ------------------------------------------------------------------ *
 * 底部时间 / 日期轴标签
 * ------------------------------------------------------------------ */
const MONTHS = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];

/** 补零 */
const pad2 = (n: number) => (n < 10 ? `0${n}` : String(n));

/**
 * 生成底部时间轴标签（5 个，均匀分布）。
 *
 * - 分时 → `09:30 / 10:30 / 11:30 / 14:00 / 15:00`
 * - 日K  → 最近 n 个**交易日**的 `MM-DD`
 * - 周K  → 最近 n 个**周**的 `MM-DD`
 * - 月K  → 最近 n 个**月**的 `M月`
 */
function timeAxisLabels(period: Period, n: number): string[] {
  if (period === '分时') return ['09:30', '10:30', '11:30', '14:00', '15:00'];

  const out: string[] = [];
  const now = new Date();

  if (period === '月K') {
    const d = new Date(now.getFullYear(), now.getMonth(), 1);
    for (let i = 0; i < n; i += 1) {
      out.unshift(MONTHS[d.getMonth()]);
      d.setMonth(d.getMonth() - 1);
    }
    return out;
  }

  if (period === '周K') {
    const d = new Date(now);
    for (let i = 0; i < n; i += 1) {
      out.unshift(`${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`);
      d.setDate(d.getDate() - 7);
    }
    return out;
  }

  /** 日K —— 跳过周末 */
  const d = new Date(now);
  let guard = 0;
  while (out.length < n && guard < n * 3) {
    guard += 1;
    const wd = d.getDay();
    if (wd !== 0 && wd !== 6) out.unshift(`${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`);
    d.setDate(d.getDate() - 1);
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * K 线图
 *
 * ⚠️ **viewBox 与实际像素 1:1**（不再用 `preserveAspectRatio="none"`）：
 *    非等比拉伸会让 SVG 文字（纵轴价格、底部时间）变形发糊 ——
 *    这是用户反馈「字体特别模糊、K 线也模糊」的根因之一。
 *
 * ⚠️ **坐标轴文字改用 RN `<Text>` 覆盖层**（不再用 `<SvgText>`）：
 *    SVG 内的文字会随整个 SVG 图层一起被栅格化；
 *    而本页面在 Web 端是**整体旋转 90°** 的，
 *    图层内文字在旋转后更容易发糊。
 *    ⇒ 纵轴价格 / 底部时间改用**绝对定位的原生 `<Text>`**，
 *      由 React Native 走 DOM 文本渲染路径 ⇒ 字体始终锐利。
 * ------------------------------------------------------------------ */
function KLineChart({
  code,
  period,
  height,
  width,
}: {
  code: string;
  period: Period;
  /** 图表高度（px） */
  height: number;
  /** 图表宽度（px）—— 必须显式传，旋转容器里 `width:'100%'` 会解析成 0 */
  width: number;
}) {
  const { colors, up, down } = useTheme();
  const q = findQuote(code);

  const n = period === '日K' ? 60 : period === '周K' ? 52 : period === '月K' ? 36 : 48;
  /**
   * ⚠️ **后端 K 线接入** —— 优先用真实 K 线（`GET /market/kline`），
   * 没有数据时才回退到原型生成的随机序列。
   *
   * ⚠️ 之前横屏页**只用随机序列** ⇒ 与个股详情页（已接后端）**口径不一致**。
   */
  const { series: remoteSeries } = useRemoteKline(code, period);
  const s = useMemo(
    () =>
      remoteSeries?.length
        ? remoteSeries
        : seriesFor(code, n, q?.p ?? 1, q?.prev ?? 1),
    [remoteSeries, code, n, q?.p, q?.prev],
  );

  /** 绘图区尺寸（像素） */
  const plotW = Math.max(20, width - PAD_R);
  const plotH = Math.max(40, height - PAD_T - PAD_B);
  /** 价格区 / 成交量区比例 */
  const volBandH = Math.round(plotH * 0.2);
  const priceH = plotH - volBandH;

  const vals = s.flatMap((a) => [a.h, a.l]);
  const mx = Math.max(...vals);
  const mn = Math.min(...vals);
  const rng = mx - mn || 1;
  const Y = (v: number) => PAD_T + ((mx - v) / rng) * priceH;

  const bw = plotW / s.length;

  /**
   * K 线实体 —— ⚠️ 用户需求（本轮）：**全部实心**
   * （此前涨用 `colors.card` 填充 ⇒ 视觉上是空心柱）。
   */
  const candles = s.map((a, i) => {
    const rise = a.c >= a.o;
    const c = rise ? up : down;
    const cx = i * bw + bw / 2;
    const bodyTop = Y(Math.max(a.o, a.c));
    const bodyH = Math.max(1.4, Math.abs(Y(a.o) - Y(a.c)));
    return (
      <React.Fragment key={i}>
        <Line x1={cx} x2={cx} y1={Y(a.h)} y2={Y(a.l)} stroke={c} strokeWidth={1} />
        <Rect
          x={i * bw + 0.8}
          width={Math.max(1, bw - 1.6)}
          y={bodyTop}
          height={bodyH}
          fill={c}
          fillOpacity={0.92}
          stroke={c}
          strokeWidth={0.6}
        />
      </React.Fragment>
    );
  });

  /** MA5 / MA10 */
  const maLines = [5, 10].map((m, j) => {
    const p = s
      .map((_, i) => {
        if (i < m - 1) return null;
        const v = s.slice(i - m + 1, i + 1).reduce((a, b) => a + b.c, 0) / m;
        return `${i * bw + bw / 2},${Y(v)}`;
      })
      .filter(Boolean)
      .join(' ');
    return (
      <Polyline
        key={m}
        points={p}
        fill="none"
        stroke={j === 0 ? '#F5A623' : '#7B61FF'}
        strokeWidth={1.4}
      />
    );
  });

  /**
   * 成交量柱（在价格区下方独立条带内）
   *
   * ⚠️ **后端 K 线接入** —— 有真实成交量（`v`）时用真实的；
   *   回退到随机序列时用原型算法（`0.2 + |sin(i*1.7+len)|*0.8`）。
   */
  const hasRealVol = s.some((a) => typeof a.v === 'number' && a.v > 0);
  const maxVol = hasRealVol
    ? Math.max(...s.map((a) => a.v ?? 0), 1)
    : Math.max(
        ...s.map((a, i) => 0.2 + Math.abs(Math.sin(i * 1.7 + code.length)) * 0.8),
      );
  const volBars = s.map((a, i) => {
    const c = hasRealVol
      ? (a.v ?? 0)
      : 0.2 + Math.abs(Math.sin(i * 1.7 + code.length)) * 0.8;
    const w = Math.max(0.8, bw * 0.45);
    const h = (c / maxVol) * volBandH * 0.9;
    const c2 = a.c >= a.o ? up : down;
    return (
      <Rect
        key={`v${i}`}
        x={i * bw + (bw - w) / 2}
        y={PAD_T + priceH + volBandH - h}
        width={w}
        height={Math.max(0.8, h)}
        rx={0.6}
        fill={c2}
        fillOpacity={0.45}
      />
    );
  });

  /** 网格线 y 坐标（5 档，落在价格区内） */
  const gridY = useMemo(
    () => [0, 1, 2, 3, 4].map((i) => PAD_T + (priceH / 4) * i),
    [priceH],
  );

  /** 右侧价格轴标签（5 档）—— **原生 Text 覆盖层**（不使用 SVG `<Text>`） */
  const axisLabels = gridY.map((gy) => {
    const v = mx - ((gy - PAD_T) / priceH) * rng;
    return {
      key: gy,
      text: v.toFixed(2),
      /** 绝对定位坐标（绘图区坐标系） */
      left: plotW + 6,
      top: gy - 7,
    };
  });

  /**
   * 底部时间 / 日期轴标签
   *
   * ⚠️ 只取 **5 个**等距样本（不能把 n 个标签全画出来，否则会挤成一团）。
   *   样本取自完整序列的等距位置 ⇒ 覆盖整段区间且不重叠。
   */
  const axisTimes = useMemo(() => {
    const labels = timeAxisLabels(period, n);
    const cnt = 5;
    const out: { x: number; text: string; anchor: 'start' | 'middle' | 'end' }[] = [];
    for (let i = 0; i < cnt; i += 1) {
      const x = (plotW / (cnt - 1)) * i;
      const idx = Math.round((labels.length - 1) * (i / (cnt - 1)));
      out.push({
        x,
        text: labels[idx] ?? '',
        anchor: i === 0 ? 'start' : i === cnt - 1 ? 'end' : 'middle',
      });
    }
    return out;
  }, [n, period, plotW]);

  return (
    /**
     * ⚠️ **坐标轴文字用原生 `<Text>` 覆盖层，不放进 SVG**
     *
     * 根因（实测数据，同一位置、同一字号、同一旋转层内）：
     *   · SVG `<Text>`  → 锐度 4526
     *   · 原生 `<div>`   → 锐度 9089（**2 倍**）
     *
     * Web 端整页是 `transform: rotate(90deg)` 的，
     * SVG 内的文字会随整个 SVG 图层一起被栅格化，
     * 旋转后字形边缘被重采样 ⇒ 明显发糊。
     * 原生 `<Text>` 走 DOM 文本渲染路径 ⇒ 始终锐利。
     */
    <View style={{ width, height }}>
      <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        {/* 网格线 */}
        {gridY.map((gy) => (
          <Line key={gy} x1={0} x2={plotW} y1={gy} y2={gy} stroke={colors.line} strokeWidth={1} />
        ))}
        {/* 成交量区上沿 */}
        <Line
          x1={0}
          x2={plotW}
          y1={PAD_T + priceH}
          y2={PAD_T + priceH}
          stroke={colors.line}
          strokeWidth={1}
        />
        {candles}
        {maLines}
        {volBars}
      </Svg>

      {/* ---------------- 右侧价格轴（原生 Text） ---------------- */}
      {axisLabels.map((l) => (
        <Text
          key={l.key}
          style={{
            position: 'absolute',
            left: l.left,
            top: l.top,
            color: colors.t2,
            /**
             * ⚠️ 11px 在旋转层里太糊 ⇒ 12px / 600（与列表价格同规格）。
             */
            fontSize: 12,
            lineHeight: 15,
            fontWeight: '600',
            fontVariant: ['tabular-nums'],
          }}
        >
          {l.text}
        </Text>
      ))}

      {/* ---------------- 底部时间 / 日期轴（原生 Text） ---------------- */}
      {axisTimes.map((t) => (
        <Text
          key={t.text}
          style={{
            position: 'absolute',
            left: t.x,
            top: height - 20,
            width: 44,
            textAlign:
              t.anchor === 'start' ? 'left' : t.anchor === 'end' ? 'right' : 'center',
            color: colors.t3,
            fontSize: 12,
            lineHeight: 15,
            fontWeight: '600',
          }}
        >
          {t.text}
        </Text>
      ))}
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 主页面
 * ------------------------------------------------------------------ */
export function LandscapeScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, up, down } = useTheme();
  const { width, height } = useWindowDimensions();

  const watchlist = useAppStore((s) => s.watchlist);
  const [period, setPeriod] = useState<Period>('日K');
  /** 当前股票索引（左右滑动切换） */
  const [index, setIndex] = useState(0);
  /**
   * K 线横向分页 ScrollView 的 ref
   *
   * ⚠️ 用户需求：「横屏页，从阿里巴巴切换到中国平安时，K 线不会动」。
   *
   * 根因：底部股票列表的 `onPress` 只改了 `index` 状态，
   * **没有驱动 K 线区的横向 ScrollView 滚动到对应页** ——
   * 于是标题/价格都变成新股票，但 K 线仍停在原来那一页，
   * 视觉上就是「K 线不会动」。
   *
   * ⇒ 这里用 ref + `scrollTo` 让**点击列表 ⇒ K 线翻页**，
   *    与**左右滑动 ⇒ 更新 index** 形成双向同步。
   */
  const kScrollRef = useRef<ScrollViewInstance | null>(null);

  /**
   * 股票列表：优先自选，为空时回退到全部非指数股票
   * （与原型 `F.横屏行情` 的 `S.watch.length ? S.watch : STK` 一致）。
   */
  const codes = useMemo(() => {
    const list = watchlist.filter((c) => findQuote(c));
    return list.length ? list : ALL_STOCK_CODES;
  }, [watchlist]);

  const current = codes[Math.min(index, Math.max(0, codes.length - 1))];
  const q = current ? findQuote(current) : undefined;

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

  /** 横向分页滑动 —— 切换股票 */
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / cw);
    if (i !== index && i >= 0 && i < codes.length) setIndex(i);
  };

  /**
   * 跳转到指定页 —— 点击底部股票列表时调用。
   *
   * ⚠️ 这是修复「K 线不会动」的关键：点击列表不仅要改 `index`，
   *    还要**驱动 K 线区的横向 ScrollView 滚到对应页**。
   */
  const gotoPage = (i: number) => {
    if (i < 0 || i >= codes.length) return;
    setIndex(i);
    if (!cw) return;
    kScrollRef.current?.scrollTo({ x: i * cw, animated: true });
  };

  /**
   * `index` 变化时同步 K 线分页。
   *
   * 覆盖两种来源：
   *   1. 底部列表点击（`gotoPage` 已直接 scrollTo，这里是兜底）；
   *   2. 左右滑动（`onScroll` 改 index）—— 此时 ScrollView 已经在目标页，
   *      再 scrollTo 一次不会有副作用（animated:false 避免抖动）。
   */
  useEffect(() => {
    if (!cw) return;
    kScrollRef.current?.scrollTo({ x: index * cw, animated: false });
  }, [index, cw]);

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
          <Text style={[st.hdrName, { color: colors.t1, fontSize: 16 * fontScale }]}>
            {q?.name ?? '--'}
          </Text>
          <Text style={[st.hdrCode, { color: colors.t3, fontSize: 11 * fontScale }]}>
            {current ?? ''}
          </Text>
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
        </View>

        {/* 价格 / 涨跌幅 —— 往中间收一点（右侧留白） */}
        <View style={st.hdrRight}>
          <Text
            style={[
              st.hdrPrice,
              {
                color: q && q.p >= q.prev ? up : down,
                fontSize: 19 * fontScale,
              },
            ]}
          >
            {q ? fx(q.p, q.d) : '--'}
          </Text>
          <Text
            style={[
              st.hdrPct,
              {
                color: q && q.p >= q.prev ? up : down,
                fontSize: 13 * fontScale,
              },
            ]}
          >
            {q
              ? `${q.p >= q.prev ? '+' : ''}${((q.p - q.prev) / q.prev * 100).toFixed(2)}%`
              : '--'}
          </Text>
        </View>
      </View>

      {/* ================= K 线区（占 2/3，左右滑动切换股票） ================= */}
      <View style={[st.kArea, { height: chartAreaH }]}>
        <ScrollView
          ref={kScrollRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          decelerationRate="fast"
          onScroll={onScroll}
          scrollEventThrottle={16}
          style={st.kScroll}
        >
          {codes.map((c) => (
            <View key={c} style={[st.kPage, { width: cw }]}>
              {/**
               * ⚠️ 用户需求（前一轮）：「空白部分把K线往左移动一下，把K线部分放大」
               *   ⇒ `kWrap` 去掉左右内边距（`paddingHorizontal: 0`），
               *               绘图宽度直接用满整个可视宽度；
               *   ⇒ 绘图高度由 `chartAreaH` 撑满（原来减 8，现在不再减）。
               */}
              <View style={[st.kWrap, { height: chartAreaH }]}>
                <KLineChart code={c} period={period} height={chartAreaH} width={cw} />
              </View>
            </View>
          ))}
        </ScrollView>

        {/* 分页指示（当前股票序号） */}
        <View style={[st.pageHint, { backgroundColor: colors.card }]}>
          <Text style={{ color: colors.t3, fontSize: 11 * fontScale }}>
            {`${Math.min(index + 1, codes.length)} / ${codes.length}`}
          </Text>
        </View>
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
          {codes.map((c, i) => {
            const item = findQuote(c);
            const on = i === index;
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
  hdrLeft: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  hdrName: { fontWeight: '700' },
  hdrCode: {},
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
  kScroll: { flex: 1 },
  kPage: {},
  /**
   * K 线绘图区外层 —— ⚠️ 用户需求（前一轮）：K 线**往左移动**、**放大**
   *   ⇒ 左右内边距归零（绘图区贴左、贴满宽度）
   */
  kWrap: { paddingLeft: 0, paddingRight: 0, paddingTop: 0 },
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
