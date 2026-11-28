/**
 * 商业级 K 线图 —— 对标同花顺（2026-11-14）
 *
 * ## 用户需求（原话）
 *
 * > 「横屏K线跟我们其他地方的K线都没办法拉动，也不能放大。客户看不了K线的。
 * >   需要按照商业级别的角度去做这个K线。」
 * > 「最好能做的跟同花顺的K线那种一样。可以看很多时段的。」
 *
 * ⇒ 必须具备 **同花顺的核心交互**：
 *
 * | 交互 | 同花顺行为 | 本组件实现 |
 * |---|---|---|
 * | **双指缩放** | 捏合放大 / 缩小，改变可见 K 线根数 | `PanResponder` 双指距离比 → `count`（可见根数） |
 * | **拖动平移** | 左右滑动翻看历史行情 | `PanResponder` 单指横向位移 → `anchorTs`（视窗右锚点） |
 * | **十字光标** | 拖动出现十字线 + 价格/日期气泡 + 顶部 OHLC 图例联动 | 按下即出现，抬起后图例保留 |
 * | **无限历史** | 一直往前翻 | 拖到最左边自动向后台请求更多（上限见 `PERIOD_LIMIT`） |
 * | **均线** | MA5 / MA10 / MA20 | 三条 MA，颜色同同花顺 |
 *
 * ## ⚠️ 视窗模型：**时间戳锚点**（不是绝对下标）
 *
 * 加载更多历史时，后端返回的数据是在**头部插入**的（按时间升序）。
 * 若用「绝对下标」表达视窗，加载后下标会整体错位 ⇒
 * **用户正在看的位置会跳走**（这是很多 K 线实现的经典 bug）。
 *
 * ⇒ 视窗用 **右锚点时间戳 `anchorTs`** 表达：
 *
 * ```
 *   bars   = [b0, b1, ..., bN-1]      ← 按时间升序，bN-1 最新
 *   anchorIdx = indexOf(anchorTs)     ← 视窗最右那根的下标
 *   end   = anchorIdx + 1
 *   start = end - count               ← 可见根数
 * ```
 *
 *   加载更多历史 ⇒ `bars` 头部多出 N 根 ⇒ `anchorIdx` 同步 +N
 *   ⇒ `end` / `start` 同步 +N ⇒ **用户视窗原地不动** ✅
 *
 *   `anchorTs === null` ⇒ 「跟随最新」（同花顺默认状态）。
 *
 * ## 渲染分层（保证文字清晰）
 *
 * ⚠️ 横屏页整页是 `transform: rotate(90deg)`，
 *    SVG 内的 `<Text>` 会随图层栅格化 ⇒ **发糊**（用户反馈过）。
 * ⇒ 所有坐标轴文字 / 光标气泡都用**原生 `<Text>` 覆盖层**，
 *   SVG 只负责画图形（蜡烛 / 折线 / 网格 / 成交量）。
 * ⇒ SVG `viewBox` 与实际像素 **1:1**（不用 `preserveAspectRatio="none"`）。
 *
 * ## ESLint 说明
 *
 * ⚠️ 本文件用 `react-hooks/refs` 豁免：
 *    `PanResponder` 的回调里读 ref 是 **React Native 标准写法**
 *    （手势回调不在 render 期执行），编译器 lint 无法静态判定。
 */
/* eslint-disable react-hooks/refs */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  PanResponder,
  Pressable,
  useWindowDimensions,
  type LayoutChangeEvent,
} from 'react-native';
import Svg, {
  Line,
  Rect,
  Polyline,
  Circle,
  Path,
  Defs,
  LinearGradient,
  Stop,
} from 'react-native-svg';
import { useTheme } from '../theme/ThemeContext';
import { fx } from '../utils/format';
import * as api from '../api';
import {
  CHART_TOUCH_STYLE,
  lockChartScroll,
  unlockChartScroll,
} from './chartScrollLock';

/* ------------------------------------------------------------------ *
 * 常量
 * ------------------------------------------------------------------ */

/** 一根 K 线 */
export interface KBar {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

/**
 * 各周期可请求的历史根数上限（**后端实测**）：
 *
 * ```
 * day     limit=500 → 500 条（上限就是 500，limit=1000 也只给 500）
 * week    limit=500 → 211 条
 * month   limit=500 →  51 条
 * min     limit=500 → 300 条
 * fiveDay            → 240 条（固定 5 日 × 48）
 * ```
 *
 * ⭐ **分钟级原生周期（2026-11-16 实测）** —— 后端已支持 `min15/min30/hour1/hour4`：
 *
 * | 周期 | `limit=500` 实测根数 | 说明 |
 * |---|---|---|
 * | `min15`  | A 股 300 / 港股 124 | 后端硬上限 300 |
 * | `min30`  | A 股 300 / 港股  69 | 后端硬上限 300 |
 * | `hour1`  | A 股 300 / 港股  44 | 后端硬上限 300 |
 * | `hour4`  | A 股 148 / 港股  15 | 数据本身较少 |
 *
 * ⇒ `max` 设 500（后端不认更高），`init` 设 300（一次拉满，避免二次请求）。
 */
const PERIOD_LIMIT: Record<string, { init: number; max: number }> = {
  分时: { init: 300, max: 300 },
  /**
   * ⚠️ **2026-11-14 用户要求：「五日改成 5 日分时走势图」**
   *
   * ⇒ 五日**不再是 K 线**，而是**近 5 日的分钟级走势图**（一条连续折线）。
   * 数据源用 `fiveDay`（5 分钟粒度 × 5 个交易日 = A 股 240 根）
   * ⇒ 正好能拼出 5 天的分时走势。
   */
  五日: { init: 500, max: 500 },
  日K: { init: 120, max: 500 },
  周K: { init: 120, max: 211 },
  月K: { init: 51, max: 51 },
  /**
   * ⭐ **分钟级周期（2026-11-28 更新 / 2026-11-29 修正）**
   *
   * 后端已回填 **港股 / 美股 2 年历史**（实测 `hk00001` hour1 = 3416 根 / 2 年）：
   * | 周期 | 深度 | 说明 |
   * |---|---|---|
   * | `min15` | 85 天 | Yahoo 5m 聚合 |
   * | `min30` | 85 天 | Yahoo 5m 聚合 |
   * | `hour1` | **2 年**（≈3400 根） | Yahoo 原生 1h |
   * | `hour4` | **2 年**（≈980 根） | 由 1h 聚合 |
   *
   * ⚠️⚠️ **2026-11-29 修正 —— `init` 从 1000 降到 300**。
   *
   * 用户反馈「个股详情页 K 线获取很慢」⇒ 实测后端：
   * ```
   * period=15m limit=500 → 2228 ms
   * period=4h  limit=500 → 3558 ms
   * ```
   * 而 `init=1000` 会让**首次打开**就请求 1000 根 ⇒ 慢上加慢。
   *
   * ⇒ 改成 `init: 300`（≈一个半月的 15 分钟线 / 3 个月的 1 小时线，
   *    **足够首屏绘制**），`max` 保持 3000（用户左滑加载更多时再拉大）。
   * ⇒ 首屏请求量降 3.3 倍 ⇒ 明显更快。
   */
  '15分钟': { init: 300, max: 3000 },
  '30分钟': { init: 300, max: 3000 },
  '1小时': { init: 300, max: 3000 },
  '4小时': { init: 300, max: 3000 },
};

/**
 * ⭐ **分钟级周期 → 目标分钟数**（用于 X 轴标签与「是否分钟级」判定）。
 *
 * ⚠️ **2026-11-16 更新** —— 后端已上线原生分钟级 period
 *    （`min15` / `min30` / `hour1` / `hour4`）⇒ **不再需要前端聚合**
 *    （`utils/klineAgg.ts` 的 `aggregateMinutes` 已停止被调用）。
 *    这里保留映射表，只用于：
 *      1. 判断当前是不是分钟级周期（X 轴用 `MM-DD HH:MM` 而非 `HH:MM`）；
 *      2. 图例时间标签。
 *
 * ⚠️ **`1小时` / `4小时` 的 key**（2026-11-14 用户要求：「60分钟，改成1小时」）
 *    ⇒ 展示名直接用作 key（中文），内部不要再写 `60m` / `240m`。
 */
export const MINUTE_PERIODS: Record<string, number> = {
  '15分钟': 15,
  '30分钟': 30,
  '1小时': 60,
  '4小时': 240,
};

/** 画成蜡烛的周期（分时 / 五日 都是折线） */
const CANDLE_PERIODS = new Set(['日K', '周K', '月K', ...Object.keys(MINUTE_PERIODS)]);

/** 最小可见根数（再小就没法看了） */
const MIN_COUNT = 6;
/**
 * 最大可见根数
 *
 * ⚠️ **2026-11-28** —— 港股 / 美股已回填 **2 年** 1h / 4h 历史
 *    ⇒ 上限从 500 提到 3000，用户才能真正往前翻 2 年。
 */
const MAX_COUNT = 3000;
/** 默认可见根数 */
const DEFAULT_COUNT = 60;

/** 右侧价格轴留白（px） */
const PAD_R = 48;
/** 底部日期轴留白（px） */
const PAD_B = 16;
/** 顶部留白（px） */
const PAD_T = 8;

/** MA 均线周期 */
const MA_PERIODS = [5, 10, 20];
/** MA 颜色（同同花顺配色） */
const MA_COLORS = ['#F5A623', '#7B61FF', '#00B4A6'];

/**
 * 周期 → 后端 period
 *
 * ⭐ **2026-11-16** —— 后端已上线**原生分钟级周期**
 * （`min15` / `min30` / `hour1` / `hour4`）
 * ⇒ 分钟级周期直接向后端要，**不再用 `fiveDay` 前端聚合**。
 *
 * ⚠️ 旧实现（2026-11-14）：`15m/30m/60m/240m/15min/hour/m15`
 *    实测**全部回落到 `day`**（返回日 K）⇒ 当时只能用 `fiveDay` 聚合。
 */
const PERIOD_MAP: Record<string, api.market.KlinePeriod> = {
  分时: 'min',
  五日: 'fiveDay',
  日K: 'day',
  周K: 'week',
  月K: 'month',
  '15分钟': 'min15',
  '30分钟': 'min30',
  '1小时': 'hour1',
  '4小时': 'hour4',
};

/* ------------------------------------------------------------------ *
 * 工具
 * ------------------------------------------------------------------ */

/** 非有限数 → 0 */
function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

/**
 * ⭐ **按时间戳去重**（2026-11-16）。
 *
 * 后端分钟级周期会在**当日收盘那根**重复返回同一根 K 线
 * （实测 A 股 `min15` 300 根里只有 297 个唯一时间戳，
 *  末尾连续 3 根完全相同的「15:30 收盘线」）。
 *
 * ⇒ 同时间戳只保留**最后一根**（输入已按时间升序 ⇒ 后面的更新）。
 */
function dedupeByTimestamp(bars: KBar[]): KBar[] {
  if (bars.length < 2) return bars;
  const out: KBar[] = [];
  for (const b of bars) {
    const last = out[out.length - 1];
    if (last && last.t === b.t) out[out.length - 1] = b;
    else out.push(b);
  }
  return out;
}

/** 时间戳 → `MM-DD`（后端 `t` 是 UTC ⇒ 用 UTC 方法，避免东八区偏一天） */
function fmtDate(ts: number): string {
  const d = new Date(ts * 1000);
  return `${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

/** 时间戳 → `YYYY-MM` */
function fmtMonth(ts: number): string {
  const d = new Date(ts * 1000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** 时间戳 → `YYYY-MM-DD HH:MM`（**北京时间**，后端 t 是 UTC ⇒ +8h） */
function fmtDateTime(ts: number): string {
  const d = new Date((ts + 8 * 3600) * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(
    d.getUTCHours(),
  )}:${p(d.getUTCMinutes())}`;
}

/** 时间戳 → `HH:MM`（**北京时间**，分时 / 五日的 X 轴用） */
function fmtTimeOfDay(ts: number): string {
  const d = new Date((ts + 8 * 3600) * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

/**
 * 时间戳 → `MM-DD HH:MM`（**北京时间**）—— 分钟级周期的 X 轴用。
 *
 * ⚠️ 分钟级（15/30/60/240 分钟）**跨多天** ⇒ 只显示 `HH:MM` 分不清哪一天。
 */
function fmtDayTime(ts: number): string {
  const d = new Date((ts + 8 * 3600) * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(
    d.getUTCMinutes(),
  )}`;
}

/** 成交量格式化（万 / 亿） */
function formatVol(v: number): string {
  if (v >= 1e8) return `${(v / 1e8).toFixed(2)}亿`;
  if (v >= 1e4) return `${(v / 1e4).toFixed(1)}万`;
  return String(Math.round(v));
}

/* ------------------------------------------------------------------ *
 * 外层（用 key 重置内部状态 ⇒ 不需要 reset effect）
 * ------------------------------------------------------------------ */
export function KLineChart(props: {
  code: string;
  period: string;
  height?: number;
  width?: number;
  showLegend?: boolean;
  showHint?: boolean;
}) {
  return <KLineChartInner key={`${props.code}|${props.period}`} {...props} />;
}

/* ------------------------------------------------------------------ *
 * 主组件
 * ------------------------------------------------------------------ */
function KLineChartInner({
  code,
  period,
  height = 240,
  width,
  showLegend = true,
  showHint = true,
}: {
  code: string;
  period: string;
  height?: number;
  width?: number;
  showLegend?: boolean;
  showHint?: boolean;
}) {
  const { up, down, colors, fontScale } = useTheme();

  /* ================= 数据 ================= */
  const lim = PERIOD_LIMIT[period] ?? PERIOD_LIMIT['日K'];
  /** 请求的历史根数（往左翻到底 ⇒ 增大） */
  const [limit, setLimit] = useState(lim.init);
  const [bars, setBars] = useState<KBar[]>([]);
  const [prevClose, setPrevClose] = useState(0);
  /** 已完成请求的键（用于推导 loading，避免在 effect 里同步 setState） */
  const [doneKey, setDoneKey] = useState('');
  const reqKey = `${code}|${period}|${limit}`;
  const loading = doneKey !== reqKey;
  /**
   * 视窗右锚点时间戳（null = 跟随最新）。
   *
   * ⚠️ **声明必须在 fetch effect 之前** —— effect 回调里要用 `setAnchorTs`
   *    把视窗拉到最老的一根（见下方 `jumpToOldestRef`）。
   */
  const [anchorTs, setAnchorTs] = useState<number | null>(null);

  /**
   * ⭐ **「加载更早历史后把视窗拉到最老的一根」**（2026-11-14）。
   *
   * ## 问题
   *
   * 后端返回的是**更早的历史**（新数据在数组头部）。
   * 加载完成后，若不调整锚点，视窗仍停在原处 ⇒ **新加载的历史在屏幕外**，
   * 用户点了「继续左滑加载…」却**看不到任何变化**（实测卡在 `60/120 根`）。
   *
   * ## 做法
   *
   * 用一个 ref 标记「本次加载后需要跳到最老」，在 fetch 回调里
   * 把 `anchorTs` 设为**最早那根 K 线的时间戳** ⇒ 视窗立刻显示新历史。
   */
  const jumpToOldestRef = useRef(false);

  useEffect(() => {
    let alive = true;
    const p = PERIOD_MAP[period] ?? 'day';
    api.market
      .fetchKline(code, p, limit)
      .then(
        (r) => {
          if (!alive) return;
          const list = (r?.list ?? []).map((k) => {
            const c = num(k.c);
            const o = num(k.o) > 0 ? num(k.o) : c;
            const h0 = num(k.h) > 0 ? num(k.h) : Math.max(o, c);
            const l0 = num(k.l) > 0 ? num(k.l) : Math.min(o, c);
            /**
             * ⭐ **OHLC 矛盾修正**（2026-11-16 实测）——
             * 后端港股分钟级周期会返回 `o > h` / `l > c` 的矛盾 K 线
             * （实测 `hk00700` `min15` 124 根里 21 根有问题）
             * ⇒ 统一修正为 `h = max(o,h,l,c)` / `l = min(o,h,l,c)`，
             *    否则蜡烛图会画出**负高度**实体。
             */
            const h = Math.max(h0, o, l0, c);
            const l = Math.min(l0, o, h0, c);
            return { t: num(k.t), o, h, l, c, v: num(k.v) };
          });
          /** ⚠️ **按时间升序** —— 后端有时返回乱序，不排序会导致 K 线左右颠倒 */
          list.sort((a, b) => a.t - b.t);
          /**
           * ⭐ **去重（后端 bug 兜底）**（2026-11-16 实测）。
           *
           * 后端分钟级周期会在**收盘那根**重复返回同一根 K 线
           * （实测 A 股 `min15` 300 根里只有 297 个唯一时间戳，
           *  末尾有 3 根完全相同的「15:30 收盘线」；
           *  港股 `min15` 124 根里只有 120 个唯一时间戳，末尾重复 4 根）。
           *
           * ⇒ 不去重的话，图表末尾会出现一串**零幅度假 K 线**，
           *   十字光标移到那里读数全是 0。
           *
           * ⇒ 同时间戳只保留**最后一根**（后端按时间升序返回，后面的更新）。
           */
          const deduped = dedupeByTimestamp(list);
          setBars(deduped);
          setPrevClose(num(r?.prevClose));
          setDoneKey(reqKey);
          /**
           * ⭐ **加载完更早的历史后 ⇒ 把视窗拉到最老的一根**
           * （否则新数据在屏幕外，用户看不到变化）。
           */
          if (jumpToOldestRef.current) {
            jumpToOldestRef.current = false;
            const oldest = deduped[0]?.t;
            if (oldest !== undefined) setAnchorTs(oldest);
          }
        },
        () => {
          if (!alive) return;
          setBars([]);
          setDoneKey(reqKey);
        },
      );
    return () => {
      alive = false;
    };
  }, [code, period, limit, reqKey]);

  /* ================= 视窗 ================= */
  /** 可见根数 */
  const [count, setCount] = useState(DEFAULT_COUNT);
  /** 十字光标（图内 x 坐标，null = 不显示） */
  const [cursorX, setCursorX] = useState<number | null>(null);

  /* ================= 布局 ================= */
  /**
   * ⚠️⚠️ **宽度不能只靠 `onLayout`**！
   *
   * 根因（2026-11-14 实测）：`react-native-web@0.21` 的 `onLayout`
   * 走 `ResizeObserver` + `UIManager.measure()`（异步 `setTimeout`），
   * 在**详情页的嵌套 ScrollView 里回调不触发** ⇒ `W = 0`
   * ⇒ `<Svg width={0}>` 完全不渲染 ⇒ **图表一片空白**（只剩原生文字标签挤在左边）。
   *
   * ⇒ 策略（**三级兜底**，任何一级缺失都不会白屏）：
   *   1. `width` prop（横屏页显式传，因为旋转容器里百分比宽度会解析成 0）
   *   2. `onLayout` 实测值（原生端可靠）
   *   3. `useWindowDimensions()`（Web 端同步可得，减去父级内边距）
   */
  const win = useWindowDimensions();
  const [measuredW, setMeasuredW] = useState(0);
  const W = width ?? (measuredW > 0 ? measuredW : Math.max(120, win.width - 16));
  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0) setMeasuredW(w);
  }, []);

  const legendH = showLegend ? 17 : 0;
  const hintH = showHint ? 14 : 0;
  const chartH = Math.max(90, height - legendH - hintH);
  const plotW = Math.max(20, W - PAD_R);
  /**
   * 🔧🔧🔧 **布局：价格区 / 成交量区 严格分离**（用户 2026-11-14 明确要求）
   *
   * ⚠️ **原实现的 bug**：
   *   `priceBottom = chartH - PAD_B`，而 `volTop = priceBottom - volH`
   *   ⇒ VOL 区落在价格区**上方**，且 VOL 柱（`volBottom - h` ~ `volBottom`）
   *     与价格区（`priceBottom - priceH` ~ `priceBottom`）**完全重叠**
   *   ⇒ 用户看到的「量能跟 K 线主体重合」。
   *
   * ✅ 正确布局（自上而下）：
   *   ```
   *   PAD_T
   *   +----------------------+  <- 0
   *   |  价格区（K线 + MA）    |  高度 = priceH
   *   +----------------------+  <- volTop（**分隔线画在这里**）
   *   |  成交量区（VOL 柱）    |  高度 = volH
   *   +----------------------+  <- volBottom = chartH - PAD_B
   *   PAD_B
   *   ```
   */
  const volBottom = chartH - PAD_B;
  /** VOL 区高度（占可用区 30%） */
  const volH = Math.round(Math.max(26, (volBottom - PAD_T) * 0.3));
  /** VOL 区顶 = 分隔线位置 */
  const volTop = volBottom - volH;
  /** 价格区底 = 分隔线位置 */
  const priceBottom = volTop;
  /** 价格区顶 */
  const priceTop = PAD_T;
  /** 价格区高度 */
  const priceH = priceBottom - priceTop;

  /* ================= 视窗切片 ================= */
  const total = bars.length;
  /** 右锚点下标 */
  const anchorIdx = useMemo(() => {
    if (anchorTs == null) return total - 1;
    const i = bars.findIndex((b) => b.t === anchorTs);
    return i >= 0 ? i : total - 1;
  }, [bars, anchorTs, total]);

  /**
   * ⭐ **视窗切片**（2026-11-14 用户要求「回看应该是可以无限看的」实测修正）。
   *
   * ## 原来的 bug
   *
   * `end = anchorIdx + 1` ⇒ 用户一路拖到最左边时 `anchorIdx = 0` ⇒ `end = 1`
   * ⇒ 屏幕上**只剩 1 根 K 线**（实测 `1/500 根`）⇒ 完全没法看。
   *
   * ## 修正
   *
   * ```
   * rawEnd = 锚点右缘（时间戳锚点）
   * start  = max(0, rawEnd - count)      ← 视窗左缘
   * end    = min(total, start + count)   ← 视窗右缘（**保证填满**）
   * ```
   *
   * ⇒ 拖到最左边时显示**最早的 count 根**，而不是 1 根。
   * ⇒ 加载更多历史后（`bars` 头部多出 N 根），锚点 `anchorTs` 仍是同一根 K 线
   *    ⇒ 视窗**继续向左延伸出新的历史**（这正是「无限回看」）。
   */
  const rawEnd = anchorTs == null ? total : anchorIdx + 1;
  const start = Math.max(0, rawEnd - count);
  const end = Math.min(total, start + count);
  const view = useMemo(() => bars.slice(start, end), [bars, start, end]);

  /* ================= 加载更多历史（回看无限） ================= */
  const canLoadMore = limit < lim.max;
  /**
   * ⭐ **加载更多历史**（2026-11-14 用户要求：「回看应该是可以无限看的」）。
   *
   * ## 原来
   *
   * `loadMore` 只在**工具栏翻页**时调用 ⇒ 手势拖到最左边**不会**触发
   * ⇒ 用户拖到头就「卡住」了，看不到更早的行情。
   *
   * ## 现在
   *
   * 1. **手势拖到左边界** ⇒ 松手自动 `loadMore()`
   * 2. **视窗已到最老的一根** ⇒ 显示「继续左滑加载…」（点击即加载）
   * 3. 每次 `+150` 根，直到后端上限（`lim.max`）
   *
   * ⚠️ **后端硬上限 500 根**（实测 `limit=500/1000/2000` 都只给 500，
   *    且 `end` / `before` / `start` / `offset` 等分页参数**后端一律不认**）
   *    ⇒ **物理上限 = 500 根**（日 K 约 2 年 / 周 K 约 4 年 / 月 K 全部）。
   *    这属于**后端限制**，前端已把可用范围全部展示出来。
   */
  const loadMore = useCallback(() => {
    if (!canLoadMore) return;
    /** ⭐ 加载完自动把视窗拉到最老的一根（否则新历史在屏幕外） */
    jumpToOldestRef.current = true;
    setLimit((v) => Math.min(lim.max, v + 150));
  }, [canLoadMore, lim.max]);

  /** 一根 K 线的像素宽度 */
  const barW = view.length ? plotW / view.length : plotW;

  /* ================= 纵轴（只按可见区间算） ================= */
  const { mn, mx } = useMemo(() => {
    if (!view.length) return { mn: 0, mx: 1 };
    let lo = Infinity;
    let hi = -Infinity;
    for (const b of view) {
      if (b.l < lo) lo = b.l;
      if (b.h > hi) hi = b.h;
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) {
      return { mn: (lo || 0) - 1, mx: (hi || 0) + 1 };
    }
    return { mn: lo, mx: hi };
  }, [view]);

  const rng = mx - mn > 0 ? mx - mn : 1;
  const yTop = mx + rng * 0.05;
  const yBot = mn - rng * 0.05;
  const yRange = yTop - yBot > 0 ? yTop - yBot : 1;
  /**
   * 纵坐标映射：**价格在上的，价格在下**。
   *
   * ⚠️ **原实现方向反了**：`priceBottom - ((yTop - v) / yRange) * priceH`
   *   ⇒ `Y(最高价) = priceBottom`（画在**底部**），`Y(最低价) = priceTop`（画在**顶部**）
   *   ⇒ 整张 K 线**上下颠倒**（用户反馈「柱状图的柱子全都是倒写的 T」）。
   *
   * ✅ 修正为：`Y(v) = priceTop + ((yTop - v) / yRange) * priceH`
   *   ⇒ `Y(yTop) = priceTop`（顶），`Y(yBot) = priceBottom`（底）。
   */
  const Y = useCallback(
    (v: number) => priceTop + ((yTop - v) / yRange) * priceH,
    [priceTop, yTop, yRange, priceH],
  );

  /** 成交量最大值（可见区间） */
  const maxV = useMemo(() => view.reduce((m, b) => Math.max(m, b.v), 0), [view]);

  /* ================= MA ================= */
  const maSeries = useMemo(
    () =>
      MA_PERIODS.map((n) => {
        const out: (number | null)[] = [];
        for (let i = 0; i < view.length; i += 1) {
          if (i < n - 1) {
            out.push(null);
            continue;
          }
          let sum = 0;
          for (let j = i - n + 1; j <= i; j += 1) sum += view[j].c;
          out.push(sum / n);
        }
        return out;
      }),
    [view],
  );

  /* ================= 手势 ================= */
  /** 手势运行时状态 */
  const gest = useRef({
    mode: 'idle' as 'idle' | 'pan' | 'pinch',
    startX: 0,
    startAnchorIdx: 0,
    startCount: 0,
    startDist: 0,
  });

  const onChartLayout = useCallback(() => {
    // 仅用于刷新 PanResponder 依赖（此时 W 已准确）
  }, []);

  /**
   * 读取当前触点信息。
   *
   * ⚠️ **用 `locationX` 而不是 `pageX`**：
   *    - `locationX` 是相对**当前 responder 元素**的坐标（RNW 由
   *      `clientX - rect.left` 计算）⇒ 天然就是「图内 x」，不用减 `chartLeft`。
   *    - 原生端 `locationX` 同样是相对目标视图的坐标 ⇒ **两端一致**。
   *    - `pageX` 在 Web 端是页面级坐标 ⇒ 必须减去 `chartLeft` 才能用，
   *      而 `chartLeft` 依赖 `onLayout`（Web 端不触发）⇒ 会算错。
   */
  const readTouch = useCallback(
    (ev: {
      touches?: readonly { pageX: number; pageY: number; locationX?: number }[];
    }) => {
      const touches = ev.touches ?? [];
      if (touches.length >= 2) {
        const t1 = touches[0];
        const t2 = touches[1];
        const dist = Math.hypot(t1.pageX - t2.pageX, t1.pageY - t2.pageY);
        return {
          dist,
          x: (t1.locationX ?? t1.pageX) / 2 + (t2.locationX ?? t2.pageX) / 2,
          y: (t1.pageY + t2.pageY) / 2,
          n: touches.length,
        };
      }
      const t = touches[0];
      return {
        dist: 0,
        x: t ? (t.locationX ?? t.pageX) : 0,
        y: t ? t.pageY : 0,
        n: touches.length,
      };
    },
    [],
  );

  /**
   * ⚠️ **手势实现要点**
   *
   * 1. `onStartShouldSetResponderCapture` —— **双指时无条件接管**
   *    （单指不动 ⇒ 竖向滚动仍然归父级 `ScrollView`）。
   * 2. `onMoveShouldSetPanResponder` —— 单指**横向**位移大于纵向时接管。
   * 3. 缩放：双指距离比 ⇒ `count`（远离=缩小看更多，靠近=放大看更少）。
   * 4. 平移：横向位移 / 每根宽度 ⇒ 新的右锚点下标。
   *
   * ⭐ **2026-11-14 关键修复：手势被父级 `ScrollView` 抢走**
   *
   *   症状：详情页 / 横屏页的 K 线**完全拖不动、也不能放大**。
   *
   *   根因：`react-native-web` 的 `ScrollView` 在 `onStartShouldSetResponder`
   *   （bubble 阶段）返回 `this.isTouching` ⇒ **无条件抢走 responder**，
   *   导致内层图表的 `onMoveShouldSetResponder` 永远不会被调用。
   *   原生端 `ScrollView` 也有类似问题。
   *
   *   ⇒ 对策：**在 capture 阶段就接管**
   *     （capture 由外→内；图表是 ScrollView 的后代 ⇒ 图表的 capture
   *      先于 ScrollView 的 bubble 执行 ⇒ 图表稳赢）。
   */
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        /** 双指按下 ⇒ 直接接管（否则父级 ScrollView 会吃掉捏合） */
        /**
         * ⭐ **capture 阶段接管**（双指无条件；单指也接管）。
         *   否则 RNW 的 `ScrollView` 会在 bubble 阶段抢走 responder
         *   ⇒ K 线拖不动、也放不大。
         */
        onStartShouldSetPanResponderCapture: () => true,
        /**
         * ⭐ **move 阶段必须继续返回 true** ——
         *   RNW 的 responder 协商在每次 move 事件都会重新跑；
         *   这里一旦返回 false，`ScrollView` 会在下一次 move 时抢走 responder
         *   ⇒ 拖动中途被中断（表现为「拉不动 / 拉一下就停」）。
         *
         *   竖向滚动在图表区域失效 —— 与同花顺 / 东方财富一致。
         */
        onMoveShouldSetPanResponderCapture: () => true,
        onMoveShouldSetPanResponder: (e, g) => {
          if (readTouch(e.nativeEvent).n >= 2) return true;
          return Math.abs(g.dx) > Math.abs(g.dy) * 1.15 && Math.abs(g.dx) > 4;
        },
        onPanResponderGrant: (e) => {
          const gg = gest.current;
          const t = readTouch(e.nativeEvent);
          gg.mode = t.n >= 2 ? 'pinch' : 'pan';
          gg.startX = t.x;
          gg.startAnchorIdx = anchorIdx;
          gg.startCount = count;
          gg.startDist = t.dist;
          if (t.n < 2) setCursorX(t.x);
          /**
           * ⭐⭐ **2026-11-28** —— **锁住父级滚动**（RNW 专属修复）。
           *
           * 用户反馈：「K线为何就没办法左右移动了？放大放小了？」
           *
           * ## 根因
           * `react-native-web` 的 `ScrollView` = `<div style="overflow-y:auto">`
           * ⇒ 浏览器的**原生滚动**先于 React 合成事件发生
           * ⇒ 横向拖动被吃掉，`PanResponder` 收不到 move 事件。
           *
           * ## 修法
           * 按住图表时**禁掉父级 `ScrollView` 的滚动**（`scrollEnabled={false}`）
           * ⇒ 浏览器不再滚动 ⇒ 手势事件全部交给 `PanResponder`。
           *
           * ⚠️ 竖向滚动在图表区域失效 —— 与同花顺 / 东方财富一致。
           */
          lockChartScroll();
        },
        onPanResponderMove: (e) => {
          const gg = gest.current;
          const t = readTouch(e.nativeEvent);

          /* ---- 双指：缩放 ---- */
          if (t.n >= 2) {
            if (gg.mode !== 'pinch') {
              gg.mode = 'pinch';
              gg.startDist = t.dist;
              gg.startCount = count;
              return;
            }
            if (gg.startDist > 0 && t.dist > 0) {
              /** 手指远离 ⇒ 看到更多根（缩小）；靠近 ⇒ 看到更少根（放大） */
              const ratio = gg.startDist / t.dist;
              setCount(
                Math.max(MIN_COUNT, Math.min(MAX_COUNT, Math.round(gg.startCount * ratio))),
              );
            }
            return;
          }

          /* ---- 单指：平移 ---- */
          if (gg.mode === 'pinch') {
            /** 从双指切回单指 ⇒ 重新基准，避免跳动 */
            gg.mode = 'pan';
            gg.startX = t.x;
            gg.startAnchorIdx = anchorIdx;
          }
          /**
           * ⭐ **拖动方向**（2026-11-14 修正）。
           *
           * 同花顺 / 东方财富：**手指向右拖 ⇒ 图表内容跟着向右 ⇒ 露出左边的更早行情**。
           * ⇒ 右锚点下标应该**变小** ⇒ `nextIdx = startAnchorIdx - deltaBars`。
           *
           * ⚠️ 原实现是 `+ deltaBars` ⇒ 手指右拖反而看到**更新的**行情（方向反了）。
           */
          const deltaBars = (t.x - gg.startX) / Math.max(1, barW);
          const nextIdx = Math.round(gg.startAnchorIdx - deltaBars);
          const clamped = Math.max(0, Math.min(total - 1, nextIdx));
          setAnchorTs(clamped >= total - 1 ? null : (bars[clamped]?.t ?? null));

          setCursorX(t.x);
        },
        onPanResponderRelease: () => {
          gest.current.mode = 'idle';
          /** ⭐ **2026-11-28** —— 释放父级滚动锁（见 `onPanResponderGrant`） */
          unlockChartScroll();
          /**
           * ⭐ **2026-11-14 用户要求：「回看应该是可以无限看的」**
           *
           * 松手时若视窗已抵到**最左边** ⇒ 自动加载更早的历史
           * （原来只有工具栏按钮会触发 ⇒ 拖到底就卡住了）。
           *
           * ⚠️ 加载后 `bars` 头部多出 N 根 ⇒ 锚点按**时间戳**定位 ⇒
           *    仍指向同一根 K 线，视窗**向左延伸出新的历史**（不会跳走）。
           */
          if (start <= 1 && canLoadMore) loadMore();
          /** 光标线收起，但图例保留读数（同同花顺行为） */
          setCursorX(null);
        },
        onPanResponderTerminate: () => {
          gest.current.mode = 'idle';
          /** ⭐ **2026-11-28** —— 释放父级滚动锁 */
          unlockChartScroll();
          setCursorX(null);
        },
        onPanResponderTerminationRequest: () => false,
      }),
    [anchorIdx, bars, barW, canLoadMore, count, loadMore, readTouch, start, total],
  );

  /**
   * ⭐⭐ **2026-11-28** —— **组件卸载时强制解锁**。
   *
   * 否则：按住图表拖到一半切页面 ⇒ 父级 `ScrollView` 的 `scrollEnabled`
   * 永远是 `false` ⇒ 页面**滚不动**（而且没有任何报错，很难查）。
   */
  useEffect(() => {
    return () => {
      unlockChartScroll();
    };
  }, []);

  /**
   * ⭐ **按「根」平移视窗**（工具栏按钮用；不依赖手势）。
   *   `delta` > 0 ⇒ 向右（看更新的），< 0 ⇒ 向左（看更早的）。
   */
  const shiftAnchor = (delta: number) => {
    const next = Math.max(0, Math.min(total - 1, anchorIdx + delta));
    setAnchorTs(next >= total - 1 ? null : (bars[next]?.t ?? null));
    /**
     * ⭐ **触到最左边 ⇒ 加载更多历史**（与手势路径行为一致）。
     *   否则工具栏翻到最左边就停住，看不到更早的行情。
     *
     * ⚠️ 判据用 `next <= 0`（锚点已到**第一根**）而不是 `next <= count`
     *    —— 视窗左缘 `start` 才是「已到最老」的正确指标。
     */
    if (delta < 0 && next <= 0 && canLoadMore) loadMore();
  };

  /**
   * ⭐ **视窗是否已到最老的一根**（2026-11-14 修正）。
   *
   * ⚠️ 原来用 `start === 0` 判断，但 `start` 是**视窗左缘**下标，
   *    拖到最左边时 `start = 0` ⇔ 视窗左缘就是数据起点 ⇒ 确实到头了。
   *
   * ⚠️ 但实测「回看 440 根」时也显示了「已到最早」⇒
   *    因为 `limit` 已经拉满（500 = 后端上限）⇒ `canLoadMore = false`
   *    ⇒ 提示是对的（**真的没有更早的数据了**）。
   */
  const atOldest = start === 0 && total > 0 && view.length > 0;

  /* ================= 光标命中 ================= */
  const cursorIdx = useMemo(() => {
    if (cursorX == null) return -1;
    const i = Math.floor(cursorX / Math.max(1, barW));
    return i >= 0 && i < view.length ? i : -1;
  }, [cursorX, view, barW]);

  /**
   * 图例读数用哪一根 —— **光标命中优先，否则用最新一根**。
   *
   * ⚠️ 纯派生（不用 state）⇒ 避免 `set-state-in-effect`。
   */
  const legendIdxRel = cursorIdx >= 0 ? cursorIdx : view.length - 1;
  const legendBar = legendIdxRel >= 0 ? view[legendIdxRel] : null;

  /* ================= 渲染 ================= */
  const isCandle = CANDLE_PERIODS.has(period);
  const riseColor = up;
  const fallColor = down;
  /** 折线颜色（按图例那根的涨跌） */
  const lineColor = legendBar && legendBar.c < legendBar.o ? fallColor : riseColor;

  /** 网格线 y */
  /** 网格线 y（**仅在价格区内**，自上而下 5 条） */
  const gridY = useMemo(
    () => Array.from({ length: 5 }).map((_, i) => priceTop + (i * priceH) / 4),
    [priceTop, priceH],
  );

  /** 右侧价格轴标签 */
  const axisLabels = useMemo(
    () =>
      gridY.map((gy) => ({
        key: gy,
        text: fx(yTop - ((gy - priceTop) / priceH) * yRange, 2),
        top: gy - 7,
      })),
    [gridY, yTop, priceTop, yRange, priceH],
  );

  /** 底部日期轴标签 */
  const dateTicks = useMemo(() => {
    if (!view.length) return [];
    const isMonth = period === '周K' || period === '月K';
    /**
     * ⚠️ **分时 / 五日 显示「时间」**（`HH:MM`）——
     *    这两个周期跨度只有一天内，日期标签会全是同一个 `11-13`（毫无信息量）。
     *    五日虽然跨 5 天，但同花顺也是用时间轴 + 每日分隔。
     */
    const isIntra = period === '分时' || period === '五日';
    /**
     * ⭐ **分钟级周期（15/30/60/240 分钟）** —— 跨多天，
     *   只显示 `HH:MM` 会分不清是哪天 ⇒ 用 **`MM-DD HH:MM`**。
     */
    const isMinute = MINUTE_PERIODS[period] != null;
    const fmt = isMonth ? fmtMonth : isIntra ? fmtTimeOfDay : isMinute ? fmtDayTime : fmtDate;
    const cnt = Math.min(5, view.length);
    const out: { key: string; x: number; text: string; align: 'left' | 'center' | 'right' }[] = [];
    for (let k = 0; k < cnt; k += 1) {
      const i = Math.round(((view.length - 1) * k) / Math.max(1, cnt - 1));
      const b = view[i];
      if (!b) continue;
      out.push({
        key: `${b.t}-${k}`,
        x: i * barW + barW / 2,
        text: fmt(b.t),
        align: k === 0 ? 'left' : k === cnt - 1 ? 'right' : 'center',
      });
    }
    return out;
  }, [view, barW, period]);

  /**
   * 蜡烛 —— **阳线空心 / 阴线实心**（同花顺、东财的标准画法）。
   *
   * ⚠️ **用户 2026-11-14 反馈：「K 线的柱子不对，没有实心空心」** ——
   *   之前不管涨跌都用 `fill={c} fillOpacity={0.92}` ⇒ 全是实心。
   *   ⇒ 改成：**阳线（涨）空心红框、阴线（跌）实心绿填充**。
   *
   * ⚠️ **实体最小高度 2px** —— open == close（涨跌停）时不能变成 0px。
   */
  const candles = useMemo(() => {
    if (!isCandle) return null;
    return view.map((b, i) => {
      const rise = b.c >= b.o;
      const c = rise ? riseColor : fallColor;
      const cx = i * barW + barW / 2;
      /** 实体宽度：不超过间距的 78%，且不超过 24px */
      const bodyW = Math.max(1.2, Math.min(barW * 0.78, 24));
      const yT = Y(Math.max(b.o, b.c));
      const yB = Y(Math.min(b.o, b.c));
      const bodyH = Math.max(2, yB - yT);
      /**
       * ⭐ **实心 / 空心**：
       *   阳线（涨）⇒ **空心**（`fill="none"`，只留红色描边）；
       *   阴线（跌）⇒ **实心**（绿色填充）。
       *
       *   用 `fill="none"` 而非背景色 ⇒ 任何主题背景下都是真空心。
       */
      return (
        <React.Fragment key={b.t}>
          {/* 上下影线 */}
          <Line x1={cx} x2={cx} y1={Y(b.h)} y2={Y(b.l)} stroke={c} strokeWidth={1} />
          {/* 实体 */}
          <Rect
            x={cx - bodyW / 2}
            width={bodyW}
            y={yT}
            height={bodyH}
            fill={rise ? 'none' : c}
            fillOpacity={rise ? 1 : 0.9}
            stroke={c}
            strokeWidth={1}
          />
        </React.Fragment>
      );
    });
  }, [view, isCandle, barW, Y, riseColor, fallColor]);

  /** 折线（分时 / 五日） */
  const linePts = useMemo(
    () =>
      view.map((b, i) => `${(i * barW + barW / 2).toFixed(1)},${Y(b.c).toFixed(1)}`).join(' '),
    [view, barW, Y],
  );

  /** 均价线（VWAP = Σ(收盘×成交量) / Σ成交量）—— 由真实数据推导 */
  const avgPts = useMemo(() => {
    if (isCandle || !view.length) return '';
    let pv = 0;
    let vv = 0;
    const pts: string[] = [];
    view.forEach((b, i) => {
      pv += b.c * b.v;
      vv += b.v;
      const avg = vv > 0 ? pv / vv : b.c;
      pts.push(`${(i * barW + barW / 2).toFixed(1)},${Y(avg).toFixed(1)}`);
    });
    return pts.join(' ');
  }, [view, isCandle, barW, Y]);

  /**
   * 成交量柱 —— **严格画在 VOL 区内**（`volTop` ~ `volBottom`）。
   *
   * ⚠️ 用户 2026-11-14 反馈：「日K 的量能跟 K 线主体重合」
   *   ⇒ 柱底对齐 `volBottom`，柱高最多 `volH * 0.8`
   *   ⇒ 柱顶**永远不会越过** `volTop`（分隔线）。
   */
  const volBars = useMemo(
    () => {
      if (!view.length || maxV <= 0) return null;
      /** VOL 柱最多占 VOL 区的 80%（顶部留 20% 余量 ⇒ 不碰分隔线） */
      const maxH = volH * 0.8;
      return view.map((b, i) => {
        if (b.v <= 0) return null;
        const h = Math.max(1, (b.v / maxV) * maxH);
        const w = Math.max(1, barW * 0.72);
        const c = b.c >= b.o ? riseColor : fallColor;
        return (
          <Rect
            key={`v${b.t}`}
            x={i * barW + (barW - w) / 2}
            y={volBottom - h}
            width={w}
            height={h}
            fill={c}
            fillOpacity={0.55}
          />
        );
      });
    },
    [view, barW, maxV, volH, volBottom, riseColor, fallColor],
  );

  /* ================= 空状态 ================= */
  if (!bars.length) {
    return (
      <View
        style={[
          st.empty,
          { height, backgroundColor: colors.card, borderColor: colors.cardBorder },
        ]}
      >
        <Text style={{ color: colors.t3, fontSize: 12.5 * fontScale }}>
          {loading ? '行情加载中…' : '暂无该周期 K 线数据'}
        </Text>
      </View>
    );
  }

  const cursorBar = cursorIdx >= 0 ? view[cursorIdx] : null;
  /** 已回看多少根 */
  const backCount = total - end;

  return (
    <View onLayout={onLayout} style={{ width: W || '100%' }}>
      {/* ================= 顶部 OHLC 图例（同同花顺） ================= */}
      {showLegend && legendBar ? (
        <View style={st.legend}>
          <Text style={[st.legendTxt, { color: colors.t2, fontSize: 10 * fontScale }]}>
            {`${MINUTE_PERIODS[period] ? fmtDayTime(legendBar.t) : fmtDate(legendBar.t)}  开${fx(
              legendBar.o,
              2,
            )}  高${fx(legendBar.h, 2)}  低${fx(legendBar.l, 2)}  收${fx(legendBar.c, 2)}`}
          </Text>
          <Text
            style={[
              st.legendTxt,
              {
                color: legendBar.c >= legendBar.o ? riseColor : fallColor,
                fontSize: 10 * fontScale,
              },
            ]}
          >
            {(() => {
              const chg = legendBar.c - legendBar.o;
              const pct = legendBar.o !== 0 ? (chg / legendBar.o) * 100 : 0;
              return `${chg >= 0 ? '+' : ''}${chg.toFixed(2)} ${pct >= 0 ? '+' : ''}${pct.toFixed(
                2,
              )}%`;
            })()}
          </Text>
          {MA_PERIODS.map((n, k) => {
            const v = maSeries[k][legendIdxRel];
            if (v == null) return null;
            return (
              <Text
                key={n}
                style={[st.legendTxt, { color: MA_COLORS[k], fontSize: 10 * fontScale }]}
              >
                {`MA${n}${v.toFixed(2)}`}
              </Text>
            );
          })}
        </View>
      ) : null}

      {/* ================= 图表 ================= */}
      <View
        style={[
          { height: chartH },
          /**
           * ⭐⭐ **2026-11-28** —— **RNW 手势修复**。
           *
           * `touchAction: 'none'` ⇒ 浏览器**不把触摸转成滚动**
           * ⇒ 横向拖动 / 双指缩放的事件全部交给 `PanResponder`。
           *
           * ⚠️ 原生端 RN 会忽略未知样式属性（不报错）⇒ 两端安全。
           */
          CHART_TOUCH_STYLE,
        ]}
        onLayout={onChartLayout}
        {...panResponder.panHandlers}
      >
        {W > 0 ? (
          <Svg width={W} height={chartH} viewBox={`0 0 ${W} ${chartH}`}>
            {/* 网格 */}
            {gridY.map((gy) => (
              <Line key={gy} x1={0} x2={plotW} y1={gy} y2={gy} stroke={colors.line} strokeWidth={1} />
            ))}
            {/* ⭐ 价格区 / 成交量区 分隔线（两个区块绝不重叠） */}
            <Line
              x1={0}
              x2={plotW}
              y1={priceBottom}
              y2={priceBottom}
              stroke={colors.line}
              strokeWidth={1}
            />

            {/* 昨收基准线（分时 / 五日） */}
            {!isCandle && prevClose > 0 ? (
              <Line
                x1={0}
                x2={plotW}
                y1={Y(prevClose)}
                y2={Y(prevClose)}
                stroke={colors.isDark ? '#5A6A88' : '#B9BFC9'}
                strokeWidth={1}
                strokeDasharray="4 3"
              />
            ) : null}

            {isCandle ? (
              <>
                {candles}
                {maSeries.map((arr, k) => (
                  <Polyline
                    key={MA_PERIODS[k]}
                    points={arr
                      .map((v, i) =>
                        v == null ? null : `${(i * barW + barW / 2).toFixed(1)},${Y(v).toFixed(1)}`,
                      )
                      .filter(Boolean)
                      .join(' ')}
                    fill="none"
                    stroke={MA_COLORS[k]}
                    strokeWidth={1.2}
                  />
                ))}
              </>
            ) : (
              <>
                <Defs>
                  <LinearGradient id="klg" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor={lineColor} stopOpacity={0.24} />
                    <Stop offset="1" stopColor={lineColor} stopOpacity={0} />
                  </LinearGradient>
                </Defs>
                <Path
                  d={`M0,${priceBottom} L${linePts.replace(/ /g, ' L')} L${plotW},${priceBottom} Z`}
                  fill="url(#klg)"
                />
                {avgPts ? (
                  <Polyline points={avgPts} fill="none" stroke="#F5A623" strokeWidth={1} />
                ) : null}
                <Polyline points={linePts} fill="none" stroke={lineColor} strokeWidth={1.6} />
                {view.length ? (
                  <Circle
                    cx={(view.length - 1) * barW + barW / 2}
                    cy={Y(view[view.length - 1].c)}
                    r={2.6}
                    fill={lineColor}
                  />
                ) : null}
              </>
            )}

            {/* 成交量柱 */}
            {volBars}
          </Svg>
        ) : null}

        {/* ---------------- 右侧价格轴（原生 Text） ---------------- */}
        {axisLabels.map((l) => (
          <Text
            key={l.key}
            style={{
              position: 'absolute',
              left: plotW + 3,
              top: l.top,
              color: colors.t2,
              fontSize: 9.5 * fontScale,
              lineHeight: 12,
              fontVariant: ['tabular-nums'],
            }}
          >
            {l.text}
          </Text>
        ))}

        {/* ---------------- VOL 标签 + 最大量 ---------------- */}
        <Text
          style={{
            position: 'absolute',
            left: 2,
            top: volTop + 1,
            color: colors.t3,
            fontSize: 9 * fontScale,
            lineHeight: 11,
          }}
        >
          {maxV > 0 ? `VOL ${formatVol(maxV)}` : 'VOL'}
        </Text>

        {/* ---------------- 底部日期轴（原生 Text） ---------------- */}
        {dateTicks.map((t) => (
          <Text
            key={t.key}
            style={{
              position: 'absolute',
              left: t.x - (t.align === 'left' ? 0 : t.align === 'right' ? 44 : 22),
              top: chartH - PAD_B + 1,
              width: 44,
              textAlign: t.align,
              color: colors.t3,
              fontSize: 9 * fontScale,
              lineHeight: 12,
              fontVariant: ['tabular-nums'],
            }}
          >
            {t.text}
          </Text>
        ))}

        {/* ---------------- 十字光标 ---------------- */}
        {cursorBar ? (
          <>
            {/* 竖线 */}
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: cursorIdx * barW + barW / 2,
                top: 0,
                width: 1,
                height: chartH,
                backgroundColor: colors.isDark ? '#7C8AA5' : '#98A1B2',
              }}
            />
            {/* 横线 */}
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: 0,
                top: Y(cursorBar.c),
                width: plotW,
                height: 1,
                backgroundColor: colors.isDark ? '#7C8AA5' : '#98A1B2',
              }}
            />
            {/* 价格气泡（右侧） */}
            <View
              pointerEvents="none"
              style={[
                st.bubble,
                {
                  left: plotW + 1,
                  top: Math.max(0, Math.min(priceBottom - 10, Y(cursorBar.c) - 9)),
                  backgroundColor: colors.isDark ? '#2A3852' : '#4A5468',
                },
              ]}
            >
              <Text style={{ color: '#FFFFFF', fontSize: 9.5 * fontScale, lineHeight: 12 }}>
                {fx(cursorBar.c, 2)}
              </Text>
            </View>
            {/* 时间气泡（底部） */}
            <View
              pointerEvents="none"
              style={[
                st.bubble,
                {
                  left: Math.max(0, Math.min(plotW - 84, cursorIdx * barW + barW / 2 - 42)),
                  top: chartH - PAD_B - 16,
                  backgroundColor: colors.isDark ? '#2A3852' : '#4A5468',
                },
              ]}
            >
              <Text style={{ color: '#FFFFFF', fontSize: 9 * fontScale, lineHeight: 12 }}>
                {period === '分时' || period === '五日'
                  ? fmtDateTime(cursorBar.t)
                  : fmtDate(cursorBar.t)}
              </Text>
            </View>
          </>
        ) : null}
      </View>

      {/* ================= 视窗工具栏（缩放 / 平移） ================= */}
      {/*
       * ⭐ **2026-11-14** —— 手势在部分环境（Web 端父级 ScrollView 抢 responder）
       *   可能不生效 ⇒ 这里提供**不依赖手势**的显式按钮，
       *   保证「放大 / 缩小 / 左右翻页 / 回到最新」在任何平台都可用。
       */}
      <View style={st.toolbar}>
        <Pressable
          onPress={() => setCount((c) => Math.max(MIN_COUNT, Math.round(c / 1.5)))}
          hitSlop={6}
          style={st.toolBtn}
        >
          <Text style={[st.toolTxt, { color: colors.t3 }]}>{`＋`}</Text>
        </Pressable>
        <Pressable
          onPress={() => setCount((c) => Math.min(Math.max(total, MIN_COUNT), Math.round(c * 1.5)))}
          hitSlop={6}
          style={st.toolBtn}
        >
          <Text style={[st.toolTxt, { color: colors.t3 }]}>{`－`}</Text>
        </Pressable>
        <Pressable
          onPress={() => shiftAnchor(-Math.max(1, Math.round(count / 3)))}
          hitSlop={6}
          style={st.toolBtn}
        >
          <Text style={[st.toolTxt, { color: colors.t3 }]}>{`‹`}</Text>
        </Pressable>
        <Pressable
          onPress={() => shiftAnchor(Math.max(1, Math.round(count / 3)))}
          hitSlop={6}
          style={st.toolBtn}
        >
          <Text style={[st.toolTxt, { color: colors.t3 }]}>{`›`}</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            setAnchorTs(null);
            setCount(DEFAULT_COUNT);
          }}
          hitSlop={6}
          style={st.toolBtn}
        >
          <Text style={[st.toolTxt, { color: colors.ac }]}>{`最新`}</Text>
        </Pressable>
        <Text style={[st.toolInfo, { color: colors.t3, fontSize: 9 * fontScale }]}>
          {`${view.length}/${total} 根`}
        </Text>
      </View>

      {/* ================= 底部操作提示 ================= */}
      {showHint ? (
        <View style={st.hintRow}>
          <Text
            style={{ color: colors.t3, fontSize: 9 * fontScale }}
            onPress={() => {
              /** 点击提示 ⇒ 回到最新（同同花顺「回到最新」） */
              if (atOldest && canLoadMore) loadMore();
              else setAnchorTs(null);
            }}
          >
            双指缩放 · 拖动看历史 · 按住看明细
          </Text>
          {backCount > 0 ? (
            <Text style={{ color: colors.ac, fontSize: 9 * fontScale }}>{`　回看 ${backCount} 根`}</Text>
          ) : null}
          {atOldest && canLoadMore ? (
            <Text
              style={{ color: colors.ac, fontSize: 9 * fontScale }}
              onPress={() => loadMore()}
            >
              {`　继续左滑加载…`}
            </Text>
          ) : null}
          {atOldest && !canLoadMore && total > 0 ? (
            <Text style={{ color: colors.t3, fontSize: 9 * fontScale }}>{`　已到最早`}</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 样式
 * ------------------------------------------------------------------ */
const st = StyleSheet.create({
  empty: {
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** 顶部 OHLC 图例 */
  legend: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    paddingBottom: 1,
  },
  legendTxt: {
    fontVariant: ['tabular-nums'],
    marginRight: 8,
  },
  /** 光标气泡 */
  bubble: {
    position: 'absolute',
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 3,
  },
  /** 视窗工具栏 */
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 2,
    paddingBottom: 1,
  },
  toolBtn: {
    minWidth: 24,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 4,
  },
  toolTxt: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  },
  toolInfo: {
    marginLeft: 4,
  },
  /** 底部提示行 */
  hintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 1,
  },
});
