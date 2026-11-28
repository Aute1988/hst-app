/* eslint-disable react-hooks/refs */
/**
 * **5 日分时走势图**（2026-11-14 用户要求）
 *
 * > 「五日那里改成显示 5日分时走势图」
 * > 「然后回看应该是可以无限看的」
 *
 * ## 是什么
 *
 * 同花顺的「五日」不是 5 根日 K，而是**把 5 个交易日的分时走势拼成一条连续曲线**，
 * 横轴是 5 天（每天之间有分隔），纵轴是价格，中间有**昨收基准线**。
 *
 * ```
 *  ┌──────────────────────────────────────────────┐
 *  │  ╱╲    ╱╲╱╲      ╱╲      ╱╲╱                │  ← 连续折线
 *  │ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─   │  ← 昨收基准线
 *  │  ╲╱╲╱  ╲╱   ╲╱╲╱  ╲╱╲╱╲  ╲╱                │
 *  └──────────────────────────────────────────────┘
 *    D-4        D-3        D-2        D-1       今日
 * ```
 *
 * ## 数据来源
 *
 * 后端 `GET /market/kline?period=fiveDay` 返回 **5 分钟粒度 × 5 个交易日**
 * （实测 A 股 240 根 / 港股 340 根 / 美股 396 根）
 * ⇒ 正好可以拼出 5 天的分时走势。
 *
 * ⚠️ 后端**没有**分钟级 period（`15m/30m/60m/240m` 全回落成 `day`），
 *    但 `fiveDay` 本身就是 5 分钟粒度 ⇒ 直接用，无需聚合。
 *
 * ## 「回看无限」
 *
 * ⚠️ **后端硬上限 500 根**（实测 `limit=1000 / 2000 / 5000` 都只给 500）
 *    ⇒ 单次最多 5 日 5 分钟线（240 根）。
 *
 * ⇒ 这里的「无限回看」= **5 日内任意位置自由拖动 + 缩放**，
 *    用**时间戳锚点**表达视窗（加载/切换都不会跳位）。
 *
 * ⚠️ 想要**超过 5 个交易日**的分时历史 ⇒ 必须后端支持 `period` + 时间区间参数
 *    （当前后端忽略 `start/end/offset/page` 等全部参数）⇒ 已记入缺陷文档。
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, PanResponder, Pressable, useWindowDimensions } from 'react-native';
import Svg, { Line, Path, Defs, LinearGradient, Stop, Rect } from 'react-native-svg';
import { useTheme } from '../theme/ThemeContext';
import { fx } from '../utils/format';
import * as api from '../api';
import {
  CHART_TOUCH_STYLE,
  lockChartScroll,
  unlockChartScroll,
} from './chartScrollLock';

/** 一根 5 分钟 K 线 */
interface Bar {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

/** 右侧价格轴留白 */
const PAD_R = 46;
/** 底部轴留白 */
const PAD_B = 18;
/** 顶部留白 */
const PAD_T = 8;

/** 最小可见根数 */
const MIN_COUNT = 20;
/** 最大可见根数 */
const MAX_COUNT = 500;

/**
 * ⭐ **默认可见根数（2026-11-14 修复「五日线无法左右移动」）**
 *
 * ## 原 bug
 *
 * `useState(240)` 写死 ⇒ 而后端 `period=fiveDay` **恰好只返回 240 根**
 * （A 股 5 日 × 48 根/日）⇒ `count === total` ⇒
 * `start = max(0, rawEnd - count)` **恒等于 0** ⇒ 视窗永远是全部数据
 * ⇒ **左右拖动毫无反应**（用户反馈「五日线无法左右移动」）。
 *
 * ## 修法
 *
 * 默认只显示 **2 个交易日**（按实际「每日根数」自适应），留出 3 天可拖动回看。
 * ⇒ 一进来就能左右拖，也符合同花顺「五日」默认放大到最近 2 天的观感。
 */
const DEFAULT_DAYS_VISIBLE = 2;

/** 数字兜底 */
function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

/** 时间戳 → `MM-DD`（UTC，避免东八区偏一天） */
function fmtDate(ts: number): string {
  const d = new Date(ts * 1000);
  return `${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

/** 时间戳 → `MM-DD HH:MM`（北京时间） */function fmtDayHM(ts: number): string {
  const d = new Date((ts + 8 * 3600) * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

/** 北京时间「自然日」序号（用于切分交易日） */
function dayKey(ts: number): number {
  return Math.floor((ts + 8 * 3600) / 86400);
}

/** 成交量格式化 */
function fmtVol(v: number): string {
  if (v >= 1e8) return `${(v / 1e8).toFixed(2)}亿`;
  if (v >= 1e4) return `${(v / 1e4).toFixed(1)}万`;
  return String(Math.round(v));
}

export function FiveDayChart({
  code,
  height = 240,
  width,
  showLegend = true,
  showHint = true,
}: {
  code: string;
  height?: number;
  width?: number;
  showLegend?: boolean;
  showHint?: boolean;
}) {
  const { up, down, colors, fontScale } = useTheme();

  /* ================= 数据 ================= */
  const [bars, setBars] = useState<Bar[]>([]);
  const [prevClose, setPrevClose] = useState(0);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let alive = true;
    api.market
      .fetchKline(code, 'fiveDay', 500)
      .then(
        (r) => {
          if (!alive) return;
          const list = (r?.list ?? []).map((k) => {
            const c = num(k.c);
            const o = num(k.o) > 0 ? num(k.o) : c;
            const h = num(k.h) > 0 ? num(k.h) : Math.max(o, c);
            const l = num(k.l) > 0 ? num(k.l) : Math.min(o, c);
            return { t: num(k.t), o, h, l, c, v: num(k.v) };
          });
          list.sort((a, b) => a.t - b.t);
          setBars(list);
          setPrevClose(num(r?.prevClose));
          setDone(true);
        },
        () => {
          if (!alive) return;
          setBars([]);
          setDone(true);
        },
      );
    return () => {
      alive = false;
    };
  }, [code]);

  /* ================= 视窗 ================= */
  /**
   * ⭐ **可见根数**（2026-11-14 修复「五日线无法左右移动」）。
   *
   * ⚠️ **不能写死 240** —— 后端 `fiveDay` 恰好只返回 240 根
   *    ⇒ `count === total` ⇒ `start` 恒为 0 ⇒ 拖动无反应。
   *
   * ⇒ 用 `countOverride` 记录**用户的显式缩放**（null = 未干预）；
   *    未干预时用**派生默认值**（最近 2 个交易日），不写 state ⇒ 无副作用。
   */
  const [countOverride, setCountOverride] = useState<number | null>(null);
  const [anchorTs, setAnchorTs] = useState<number | null>(null);
  const [cursorX, setCursorX] = useState<number | null>(null);

  /* ================= 布局 ================= */
  const win = useWindowDimensions();
  const [measuredW, setMeasuredW] = useState(0);
  const W = width ?? (measuredW > 0 ? measuredW : Math.max(120, win.width - 16));
  const onLayout = useCallback((e: { nativeEvent: { layout: { width: number } } }) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0) setMeasuredW(w);
  }, []);

  const legendH = showLegend ? 17 : 0;
  const hintH = showHint ? 14 : 0;
  const chartH = Math.max(90, height - legendH - hintH);
  const plotW = Math.max(20, W - PAD_R);
  /** 价格区底 / 成交量区顶（严格分离） */
  const volBottom = chartH - PAD_B;
  const volH = Math.round(Math.max(24, (volBottom - PAD_T) * 0.26));
  const priceBottom = volBottom - volH;
  const priceTop = PAD_T;
  const priceH = priceBottom - priceTop;

  /* ================= 视窗切片 ================= */
  const total = bars.length;

  /**
   * ⭐ **每个交易日的根数**（2026-11-14）。
   *
   * 后端 `fiveDay` 每根 5 分钟：
   * - A 股 240 根 / 5 日 = **48 根/日**（09:30~11:30 + 13:00~15:00）
   * - 港股 340 根 / 5 日 = **68 根/日**
   * - 美股 396 根 / 5 日 = **~79 根/日**
   *
   * ⇒ 不能写死 48，必须**按实际数据算**。
   */
  const barsPerDay = useMemo(() => {
    if (bars.length < 2) return 48;
    /** 统计每个北京自然日的根数 */
    const perDay = new Map<number, number>();
    for (const b of bars) {
      const k = dayKey(b.t);
      perDay.set(k, (perDay.get(k) ?? 0) + 1);
    }
    /** 取根数最多的那一天（最完整的一天）作为基准 */
    let best = 0;
    for (const v of perDay.values()) if (v > best) best = v;
    return best || 48;
  }, [bars]);

  /**
   * ⭐ **默认可见根数** —— 最近 `DEFAULT_DAYS_VISIBLE`（2）个交易日。
   *
   * ⇒ 留出 3 天可拖动回看（同花顺「五日」默认放大到最近 2 天）。
   */
  const defaultCount = useMemo(
    () => Math.max(MIN_COUNT, Math.min(MAX_COUNT, barsPerDay * DEFAULT_DAYS_VISIBLE)),
    [barsPerDay],
  );

  /**
   * ⭐ **有效可见根数** —— 用户没手动缩放时用派生默认值。
   */
  const effCount = countOverride ?? defaultCount;

  /** 设置可见根数（夹紧到合法范围） */
  const setCount = useCallback((v: number | ((c: number) => number)) => {
    setCountOverride((prev) => {
      const base = prev ?? defaultCount;
      const next = typeof v === 'function' ? v(base) : v;
      return Math.max(MIN_COUNT, Math.min(MAX_COUNT, Math.round(next)));
    });
  }, [defaultCount]);

  const anchorIdx = useMemo(() => {
    if (anchorTs == null) return total - 1;
    const i = bars.findIndex((b) => b.t === anchorTs);
    return i >= 0 ? i : total - 1;
  }, [bars, anchorTs, total]);
  /**
   * ⭐ **视窗切片** —— 保证**始终填满**。
   *
   * ⚠️ `end = anchorIdx + 1` 会让「拖到最左边」时只剩 1 根 ⇒ 没法看。
   * ⇒ 用「左缘 = 锚点右缘 − count」反推，拖到最左时显示**最早的 count 根**。
   */
  const rawEnd = anchorTs == null ? total : anchorIdx + 1;
  const start = Math.max(0, rawEnd - effCount);
  const end = Math.min(total, start + effCount);
  const view = useMemo(() => bars.slice(start, end), [bars, start, end]);
  const barW = view.length ? plotW / view.length : plotW;

  /* ================= 纵轴 ================= */
  const { mn, mx } = useMemo(() => {
    if (!view.length) return { mn: 0, mx: 1 };
    let lo = Infinity;
    let hi = -Infinity;
    for (const b of view) {
      if (b.l < lo) lo = b.l;
      if (b.h > hi) hi = b.h;
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) {
      return { mn: (lo || 0) * 0.99, mx: (hi || 0) * 1.01 || 1 };
    }
    return { mn: lo, mx: hi };
  }, [view]);

  /**
   * ⭐ **5 日分时图的核心：纵轴以「昨收」为中心对称**（同同花顺）。
   *
   * 昨收线在图**正中间**，上方涨、下方跌 ⇒ 视觉上直观。
   */
  const base = prevClose > 0 ? prevClose : (mn + mx) / 2;
  const halfRange = Math.max((mx - base), (base - mn), base * 0.005);
  const yTop = base + halfRange * 1.12;
  const yBot = base - halfRange * 1.12;
  const yRange = yTop - yBot > 0 ? yTop - yBot : 1;
  const Y = useCallback(
    (v: number) => priceTop + ((yTop - v) / yRange) * priceH,
    [priceTop, yTop, yRange, priceH],
  );

  /** 成交量最大值 */
  const maxV = useMemo(() => view.reduce((m, b) => Math.max(m, b.v), 0), [view]);

  /* ================= 手势 ================= */
  const gest = useRef({ startX: 0, startAnchorIdx: 0, startCount: 0, startDist: 0, mode: 'idle' as 'idle' | 'pan' | 'pinch' });

  const readTouch = useCallback(
    (ev: { touches?: readonly { pageX: number; pageY: number; locationX?: number }[] }) => {
      const touches = ev.touches ?? [];
      if (touches.length >= 2) {
        const t1 = touches[0];
        const t2 = touches[1];
        return {
          dist: Math.hypot(t1.pageX - t2.pageX, t1.pageY - t2.pageY),
          x: (t1.locationX ?? t1.pageX) / 2 + (t2.locationX ?? t2.pageX) / 2,
          n: touches.length,
        };
      }
      const t = touches[0];
      return { dist: 0, x: t ? (t.locationX ?? t.pageX) : 0, n: touches.length };
    },
    [],
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponderCapture: () => true,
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
          gg.startCount = effCount;
          gg.startDist = t.dist;
          if (t.n < 2) setCursorX(t.x);
          /** ⭐⭐ **2026-11-28** —— 锁住父级滚动（RNW 手势修复） */
          lockChartScroll();
        },
        onPanResponderMove: (e) => {
          const gg = gest.current;
          const t = readTouch(e.nativeEvent);
          if (t.n >= 2) {
            if (gg.mode !== 'pinch') {
              gg.mode = 'pinch';
              gg.startDist = t.dist;
              gg.startCount = effCount;
              return;
            }
            if (gg.startDist > 0 && t.dist > 0) {
              const ratio = gg.startDist / t.dist;
              setCount(Math.max(MIN_COUNT, Math.min(MAX_COUNT, Math.round(gg.startCount * ratio))));
            }
            return;
          }
          if (gg.mode === 'pinch') {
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
          /** ⭐ **2026-11-28** —— 释放父级滚动锁 */
          unlockChartScroll();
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
    [anchorIdx, bars, barW, effCount, readTouch, setCount, total],
  );

  /**
   * ⭐⭐ **2026-11-28** —— **组件卸载时强制解锁**（否则父级页面永远滚不动）。
   */
  useEffect(() => {
    return () => {
      unlockChartScroll();
    };
  }, []);

  /* ================= 光标命中 ================= */
  const cursorIdx = useMemo(() => {
    if (cursorX == null) return -1;
    const i = Math.floor(cursorX / Math.max(1, barW));
    return i >= 0 && i < view.length ? i : -1;
  }, [cursorX, view, barW]);
  const legendIdx = cursorIdx >= 0 ? cursorIdx : view.length - 1;
  const legendBar = legendIdx >= 0 ? view[legendIdx] : null;

  /* ================= 渲染数据 ================= */
  const linePts = useMemo(
    () =>
      view.map((b, i) => `${(i * barW + barW / 2).toFixed(1)},${Y(b.c).toFixed(1)}`).join(' '),
    [view, barW, Y],
  );

  /** 均价线（VWAP） */
  const avgPts = useMemo(() => {
    if (!view.length) return '';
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
  }, [view, barW, Y]);

  /** 折线颜色（按昨收） */
  const lineColor = base > 0 && legendBar ? (legendBar.c >= base ? up : down) : up;

  /** 成交量柱 */
  const volBars = useMemo(() => {
    if (!view.length || maxV <= 0) return null;
    const maxH = volH * 0.78;
    return view.map((b, i) => {
      if (b.v <= 0) return null;
      const h = Math.max(1, (b.v / maxV) * maxH);
      const w = Math.max(1, barW * 0.7);
      const c = b.c >= base ? up : down;
      return <Rect key={`v${b.t}`} x={i * barW + (barW - w) / 2} y={volBottom - h} width={w} height={h} fill={c} fillOpacity={0.5} />;
    });
  }, [view, barW, maxV, volH, volBottom, up, down, base]);

  /**
   * ⭐ **每日分隔线 + 日期标签**（同花顺「五日」的关键视觉）。
   *
   * 后端 5 分钟线的 `t` 是**该 K 线的结束时刻**，
   * 所以「换日」= 时间戳的**北京自然日**变了。
   */
  const dayMarks = useMemo(() => {
    const out: { x: number; label: string }[] = [];
    let prev = -1;
    view.forEach((b, i) => {
      const dk = dayKey(b.t);
      if (dk !== prev) {
        prev = dk;
        /** 第一个不画（左边框），最后一个单独标「今日」 */
        if (i > 0) out.push({ x: i * barW, label: fmtDate(b.t) });
      }
    });
    return out;
  }, [view, barW]);

  /** 底部日期轴标签（每个交易日一个，标在该日**起点**） */
  const dateTicks = useMemo(() => {
    if (!view.length) return [];
    /** 每个交易日的起点（x）与日期 */
    const dayStarts: { x: number; text: string }[] = [];
    let prev = -1;
    view.forEach((b, i) => {
      const dk = dayKey(b.t);
      if (dk !== prev) {
        prev = dk;
        dayStarts.push({ x: i * barW, text: fmtDate(b.t) });
      }
    });
    const cnt = Math.min(5, dayStarts.length);
    const out: { key: string; x: number; text: string; align: 'left' | 'center' | 'right' }[] = [];
    for (let k = 0; k < cnt; k += 1) {
      /**
       * ⭐ **均匀取样** —— 5 个交易日时全取；少于 5 天时按等距取，
       *    避免最后一格与倒数第二格重复（实测会出现 `11-13 / 11-13`）。
       */
      const idx = Math.round(((dayStarts.length - 1) * k) / Math.max(1, cnt - 1));
      const d = dayStarts[idx];
      if (!d) continue;
      const isLast = k === cnt - 1;
      out.push({
        key: `d${k}${d.text}${idx}`,
        /** 最后一个标签靠右对齐（贴图表右缘） */
        x: isLast ? plotW : Math.max(0, Math.min(plotW, d.x)),
        text: d.text,
        align: k === 0 ? 'left' : isLast ? 'right' : 'center',
      });
    }
    return out;
  }, [view, barW, plotW]);

  /** 右侧价格轴 */
  const axisLabels = useMemo(
    () =>
      Array.from({ length: 5 }).map((_, i) => {
        const gy = priceTop + (i * priceH) / 4;
        const v = yTop - ((gy - priceTop) / priceH) * yRange;
        return { key: gy, text: fx(v, 2), top: gy - 7 };
      }),
    [priceTop, priceH, yTop, yRange],
  );

  /** 涨跌百分比（相对昨收） */
  const changePct = legendBar && base > 0 ? ((legendBar.c - base) / base) * 100 : 0;

  if (!bars.length) {
    return (
      <View style={[st.empty, { height, backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
        <Text style={{ color: colors.t3, fontSize: 12.5 * fontScale }}>
          {done ? '暂无 5 日分时数据' : '行情加载中…'}
        </Text>
      </View>
    );
  }

  const shiftAnchor = (delta: number) => {
    const next = Math.max(0, Math.min(total - 1, anchorIdx + delta));
    setAnchorTs(next >= total - 1 ? null : (bars[next]?.t ?? null));
  };

  /** 已回看多少根（视窗右缘之后还剩多少数据） */
  const backCount = total - end;
  /** 视窗是否已到最老的一根 */
  const atOldest = start === 0 && total > 0 && view.length > 0;

  return (
    <View onLayout={onLayout} style={{ width: W || '100%' }}>
      {/* ================= 顶部图例 ================= */}
      {showLegend && legendBar ? (
        <View style={st.legend}>
          <Text style={[st.legendTxt, { color: colors.t2, fontSize: 10 * fontScale }]}>
            {`${fmtDayHM(legendBar.t)}  开${fx(legendBar.o, 2)}  高${fx(legendBar.h, 2)}  低${fx(legendBar.l, 2)}  收${fx(legendBar.c, 2)}`}
          </Text>
          <Text style={[st.legendTxt, { color: changePct >= 0 ? up : down, fontSize: 10 * fontScale }]}>
            {`${changePct >= 0 ? '+' : ''}${changePct.toFixed(2)}%`}
          </Text>
        </View>
      ) : null}

      {/* ================= 图表 ================= */}
      <View
        style={[{ height: chartH }, CHART_TOUCH_STYLE]}
        {...panResponder.panHandlers}
      >
        {W > 0 ? (
          <Svg width={W} height={chartH} viewBox={`0 0 ${W} ${chartH}`}>
            {/* 网格 */}
            {Array.from({ length: 5 }).map((_, i) => {
              const gy = priceTop + (i * priceH) / 4;
              return <Line key={gy} x1={0} x2={plotW} y1={gy} y2={gy} stroke={colors.line} strokeWidth={1} />;
            })}
            {/* 每日分隔线 */}
            {dayMarks.map((d, i) => (
              <Line key={`dm${i}`} x1={d.x} x2={d.x} y1={priceTop} y2={priceBottom} stroke={colors.line} strokeWidth={1} strokeDasharray="3 3" />
            ))}
            {/* 昨收基准线（中轴） */}
            {base > 0 ? (
              <Line
                x1={0}
                x2={plotW}
                y1={Y(base)}
                y2={Y(base)}
                stroke={colors.isDark ? '#5A6A88' : '#B9BFC9'}
                strokeWidth={1}
                strokeDasharray="4 3"
              />
            ) : null}
            {/* 价格区 / 成交量区分隔线 */}
            <Line x1={0} x2={plotW} y1={priceBottom} y2={priceBottom} stroke={colors.line} strokeWidth={1} />

            {/* 渐变面积 + 折线 + 均价线 */}
            <Defs>
              <LinearGradient id="fd5" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={lineColor} stopOpacity={0.22} />
                <Stop offset="1" stopColor={lineColor} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            {linePts ? (
              <Path d={`M0,${priceBottom} L${linePts.replace(/ /g, ' L')} L${plotW},${priceBottom} Z`} fill="url(#fd5)" />
            ) : null}
            {avgPts ? <Path d={`M${avgPts.replace(/ /g, ' L')}`} fill="none" stroke="#F5A623" strokeWidth={1} /> : null}
            {linePts ? <Path d={`M${linePts.replace(/ /g, ' L')}`} fill="none" stroke={lineColor} strokeWidth={1.5} /> : null}

            {/* 成交量柱 */}
            {volBars}
          </Svg>
        ) : null}

        {/* 右侧价格轴 */}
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

        {/* 昨日收盘基准标签 */}
        {base > 0 ? (
          <Text
            style={{
              position: 'absolute',
              left: 2,
              top: Y(base) - 7,
              color: colors.t3,
              fontSize: 9 * fontScale,
              lineHeight: 11,
            }}
          >
            {`昨收 ${fx(base, 2)}`}
          </Text>
        ) : null}

        {/* VOL 标签 */}
        <Text
          style={{
            position: 'absolute',
            left: 2,
            top: priceBottom + 1,
            color: colors.t3,
            fontSize: 9 * fontScale,
            lineHeight: 11,
          }}
        >
          {maxV > 0 ? `VOL ${fmtVol(maxV)}` : 'VOL'}
        </Text>

        {/* 底部日期轴 */}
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

        {/* 十字光标 */}
        {cursorIdx >= 0 && legendBar ? (
          <>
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
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: 0,
                top: Y(legendBar.c),
                width: plotW,
                height: 1,
                backgroundColor: colors.isDark ? '#7C8AA5' : '#98A1B2',
              }}
            />
            <View
              pointerEvents="none"
              style={[
                st.bubble,
                {
                  left: plotW + 1,
                  top: Math.max(0, Math.min(priceBottom - 10, Y(legendBar.c) - 9)),
                  backgroundColor: colors.isDark ? '#2A3852' : '#4A5468',
                },
              ]}
            >
              <Text style={{ color: '#FFFFFF', fontSize: 9.5 * fontScale, lineHeight: 12 }}>{fx(legendBar.c, 2)}</Text>
            </View>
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
              <Text style={{ color: '#FFFFFF', fontSize: 9 * fontScale, lineHeight: 12 }}>{fmtDayHM(legendBar.t)}</Text>
            </View>
          </>
        ) : null}
      </View>

      {/* ================= 工具栏 ================= */}
      <View style={st.toolbar}>
        <Pressable onPress={() => setCount((c) => c / 1.5)} hitSlop={6} style={st.toolBtn}>
          <Text style={[st.toolTxt, { color: colors.t3 }]}>{`＋`}</Text>
        </Pressable>
        <Pressable onPress={() => setCount((c) => c * 1.5)} hitSlop={6} style={st.toolBtn}>
          <Text style={[st.toolTxt, { color: colors.t3 }]}>{`－`}</Text>
        </Pressable>
        <Pressable onPress={() => shiftAnchor(-Math.max(1, Math.round(effCount / 3)))} hitSlop={6} style={st.toolBtn}>
          <Text style={[st.toolTxt, { color: colors.t3 }]}>{`‹`}</Text>
        </Pressable>
        <Pressable onPress={() => shiftAnchor(Math.max(1, Math.round(effCount / 3)))} hitSlop={6} style={st.toolBtn}>
          <Text style={[st.toolTxt, { color: colors.t3 }]}>{`›`}</Text>
        </Pressable>
        <Pressable onPress={() => { setAnchorTs(null); setCountOverride(null); }} hitSlop={6} style={st.toolBtn}>
          <Text style={[st.toolTxt, { color: colors.ac }]}>{`最新`}</Text>
        </Pressable>
        <Text style={[st.toolInfo, { color: colors.t3, fontSize: 9 * fontScale }]}>{`${view.length}/${total} 根`}</Text>
      </View>

      {/* ================= 提示 ================= */}
      {showHint ? (
        <View style={st.hintRow}>
          <Text style={{ color: colors.t3, fontSize: 9 * fontScale }}>双指缩放 · 拖动看历史 · 按住看明细</Text>
          {backCount > 0 ? (
            <Text style={{ color: colors.ac, fontSize: 9 * fontScale }}>{`　回看 ${backCount} 根`}</Text>
          ) : null}
          {atOldest ? (
            <Text style={{ color: colors.t3, fontSize: 9 * fontScale }}>{`　已到最早（后端仅提供 5 日分时）`}</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  empty: {
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
  bubble: {
    position: 'absolute',
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 3,
  },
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
  hintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 1,
  },
});
