/**
 * 个股资金流向 —— 对应原型 `组件/详情/49_资金流向_流入流出_成交统计.html`
 *
 * 结构：
 *   1. 顶部：环形图（主力/散户 流入流出占比）+ 四项图例
 *   2. 近 5 日主力净流入（元）双向柱状图
 *   3. 流入和流出：超大单 / 大单 / 中单 / 小单 对比条 + 合计
 *   4. 成交统计：六宫格 + 主动买卖比例条
 */
import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '../theme/ThemeContext';
import { SecTitle } from './ui';

/* ------------------------------------------------------------------ *
 * 数据
 * ------------------------------------------------------------------ */

export interface SfLegend {
  label: string;
  value: number;
  /** 0 主力流入 / 1 散户流入 / 2 散户流出 / 3 主力流出 */
  slot: 0 | 1 | 2 | 3;
}

export interface SfDay {
  date: string;
  value: number;
}

export interface SfOrderType {
  label: string;
  inflow: number;
  outflow: number;
}

export interface SfStats {
  volume: string;
  amount: string;
  turnover: string;
  avg: string;
  activeBuy: string;
  activeSell: string;
}

/** 5 日主力净流入演示数据 */
export const SF_DAYS_5: SfDay[] = [
  { date: '10/25', value: -630.3 },
  { date: '10/26', value: 750.13 },
  { date: '10/27', value: 229.9 },
  { date: '10/28', value: -745.44 },
  { date: '10/29', value: -327.39 },
];

/** 流入流出明细（单位：万元） */
export const SF_ORDER_TYPES: SfOrderType[] = [
  { label: '超大单', inflow: 3044.7, outflow: 3506.99 },
  { label: '大单', inflow: 2443.57, outflow: 2308.66 },
  { label: '中单', inflow: 2176.45, outflow: 1610.47 },
  { label: '小单', inflow: 1194.15, outflow: 1508.87 },
];

export const SF_STATS: SfStats = {
  volume: '12.00万手',
  amount: '1.75亿',
  turnover: '1.40%',
  avg: '1459.27',
  activeBuy: '5.43万',
  activeSell: '6.57万',
};

/* ------------------------------------------------------------------ *
 * 环形图
 * ------------------------------------------------------------------ */

function Donut({
  values,
  colors,
}: {
  values: number[];
  colors: string[];
}) {
  const SIZE = 118;
  const SW = 21;
  const R = (SIZE - SW) / 2;
  const C = 2 * Math.PI * R;
  const total = values.reduce((a, b) => a + b, 0) || 1;

  /** 各段弧长与偏移量（累加得到起始偏移） */
  const segs = useMemo(() => {
    // 用 reduce 累积偏移量，避免在渲染期重新赋值局部变量
    return values.reduce<{ segs: { color: string; dash: string; offset: number }[]; acc: number }>(
      (acc, v, i) => {
        const len = (v / total) * C;
        acc.segs.push({
          color: colors[i],
          dash: `${len} ${C - len}`,
          offset: -acc.acc,
        });
        acc.acc += len;
        return acc;
      },
      { segs: [], acc: 0 },
    ).segs;
  }, [values, colors, total, C]);

  return (
    <Svg width={SIZE} height={SIZE}>
      <G>
        {segs.map((s, i) => (
          <Circle
            key={i}
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={R}
            stroke={s.color}
            strokeWidth={SW}
            fill="none"
            strokeDasharray={s.dash}
            strokeDashoffset={s.offset}
            strokeLinecap="butt"
            // 从 12 点方向开始
            transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
          />
        ))}
      </G>
    </Svg>
  );
}

/* ------------------------------------------------------------------ *
 * 主组件
 * ------------------------------------------------------------------ */

export function CapitalFlow({
  legends,
  days = SF_DAYS_5,
  orderTypes = SF_ORDER_TYPES,
  stats = SF_STATS,
  tab,
  onTabChange,
}: {
  legends: SfLegend[];
  days?: SfDay[];
  orderTypes?: SfOrderType[];
  stats?: SfStats;
  tab?: string;
  onTabChange?: (t: string) => void;
}) {
  const { colors, up, down, fontScale } = useTheme();

  /** 环形图四段颜色：主力流入 / 散户流入 / 散户流出 / 主力流出 */
  const ringColors = [up, mixLight(up, colors.card), mixLight(down, colors.card), down];

  const mainIn = legends.find((l) => l.slot === 0)?.value ?? 0;
  const mainOut = legends.find((l) => l.slot === 3)?.value ?? 0;
  const net = mainIn - mainOut;

  /** 5 日柱状图最大值 */
  const maxAbs = Math.max(...days.map((d) => Math.abs(d.value)), 1);

  /**
   * 近 5 日柱状图 —— 严格对齐原型
   * `样式/components.css:1015-1023` + `组件/详情/49_资金流向_流入流出_成交统计.html`
   *
   *   `.sf-bars { display:grid; grid-template-columns:repeat(5,1fr); gap:8px; padding:0 16px; height:120px }`
   *   `.sf-bars > div { display:flex; flex-direction:column; align-items:center }`
   *   `.sf-bars em { font-style:normal; font-size:10px; height:14px }`
   *   `.sf-bars span { flex:1; width:14px; position:relative }`
   *   `.sf-bars span:before { left:-10px; right:-10px; top:50%; height:1px; background:rgba(120,135,165,.2) }`
   *   `.sf-bars i { position:absolute; left:0; width:14px; max-height:50%; border-radius:3px }`
   *   `.sf-bars i.u { background:linear-gradient(180deg,var(--up),color-mix(in srgb,var(--up) 35%,transparent)) }`
   *   `.sf-bars i.d { background:linear-gradient(0deg,var(--down),color-mix(in srgb,var(--down) 35%,transparent)) }`
   *   `.sf-bars small { font-size:10px; color:#A3ABBA; margin-top:4px }`
   *
   * 关键点：
   * 1. 柱高以**百分比**表示（相对轨道 `span` 高度），并由 `max-height:50%` 封顶 ——
   *    即最大柱高等于轨道高的一半（原型实测：轨道 87px → 最大柱 43.5px）。
   *    上柱以 `bottom:50%` 贴中线向上、下柱以 `top:50%` 贴中线向下，**上下严格对称**。
   * 2. `span` 在原型中是 `flex:1` 撑满 `.sf-bars` 的剩余高度（120 - 14 - small 行），
   *    RN 中同样用 `flex:1` 让轨道自动占满剩余空间，再按实测轨道高换算像素柱高。
   * 3. 渐变方向：
   *    `i.u` = `linear-gradient(180deg, up, up35%)` → **顶部实色、底部渐隐**
   *    `i.d` = `linear-gradient(0deg, down, down35%)` → **底部实色、顶部渐隐**
   *    （RN 的 expo-linear-gradient 用 `start/end` 表达方向：
   *     上柱 start=(0,0)→end=(0,1) 即顶部实色；
   *     下柱 start=(0,1)→end=(0,0) 即底部实色。）
   */
  const [trackH, setTrackH] = useState(0);
  /** 主动买 / 卖 数值 */
  const buyVal = parseFloat(stats.activeBuy) || 0;
  const sellVal = parseFloat(stats.activeSell) || 0;
  const buyPct = (buyVal / (buyVal + sellVal)) * 100;

  /** 合计 */
  const sumIn = orderTypes.reduce((a, b) => a + b.inflow, 0);
  const sumOut = orderTypes.reduce((a, b) => a + b.outflow, 0);
  const maxType = Math.max(...orderTypes.map((t) => Math.max(t.inflow, t.outflow)), 1);

  return (
    <View>
      {/* ---------- 顶部：环形图 + 图例 ---------- */}
      <View style={st.sfTop}>
        <View style={st.sfPieWrap}>
          <Donut values={legends.map((l) => l.value)} colors={ringColors} />
          <View style={[st.sfPieCenter, { backgroundColor: colors.card }]}>
            <Text style={[st.sfPieLabel, { color: '#98A1B2', fontSize: 10 * fontScale }]}>
              主力净流入
            </Text>
            <Text
              style={[
                st.sfPieValue,
                { color: net >= 0 ? up : down, fontSize: 13 * fontScale },
              ]}
            >
              {fmtWan(net)}
            </Text>
          </View>
        </View>

        <View style={st.sfLg}>
          {legends.map((l) => (
            <View key={l.label} style={st.sfLgItem}>
              <View style={[st.sfLgDot, { backgroundColor: ringColors[l.slot] }]} />
              <Text style={[st.sfLgText, { color: '#677085', fontSize: 12 * fontScale }]}>
                {l.label}
              </Text>
              <Text
                style={[
                  st.sfLgValue,
                  { color: colors.t1, fontSize: 12 * fontScale },
                ]}
              >
                {fmtWan(l.value)}
              </Text>
            </View>
          ))}
        </View>
      </View>

      {/* ---------- 近 5 日主力净流入 ---------- */}
      <Text style={[st.sfSub, { color: '#98A1B2', fontSize: 12 * fontScale }]}>
        近 5 日主力净流入（元）
      </Text>
      {/**
       * 原型（组件/详情/49_资金流向_流入流出_成交统计.html + 样式/components.css:1015-1023）：
       *   `.sf-bars { display:grid; grid-template-columns:repeat(5,1fr); gap:8px; padding:0 16px; height:120px }`
       *   `.sf-bars > div { display:flex; flex-direction:column; align-items:center }`
       *   `.sf-bars em { font-style:normal; font-size:10px; height:14px }`
       *   `.sf-bars span { flex:1; width:14px; position:relative }`
       *   `.sf-bars span:before { left:-10px; right:-10px; top:50%; height:1px; background:rgba(120,135,165,.2) }`
       *   `.sf-bars i { position:absolute; left:0; width:14px; max-height:50%; border-radius:3px }`
       *   `.sf-bars i.u { background:linear-gradient(180deg,var(--up),color-mix(in srgb,var(--up) 35%,transparent)) }`
       *   `.sf-bars i.d { background:linear-gradient(0deg,var(--down),color-mix(in srgb,var(--down) 35%,transparent)) }`
       *
       * 关键：柱高用「百分比」表示（相对轨道高度），并以 `max-height:50%` 封顶，
       * 上柱以 `bottom:50%` 贴中线向上、下柱以 `top:50%` 贴中线向下 —— 上下严格对称。
       */}
      <View style={st.sfBars}>
        {days.map((d) => {
          const positive = d.value >= 0;
          /** 百分比高度（原型 `height: X%`） */
          const pct = (Math.abs(d.value) / maxAbs) * 100;
          const c = positive ? up : down;
          /**
           * 实际像素高度 = 百分比 × 轨道高，并以轨道高的一半封顶
           * （等价于原型的 `max-height:50%`，RN 百分比 maxHeight 兼容性不佳，故换算为像素）
           */
          const barH =
            trackH > 0 ? Math.min((pct / 100) * trackH, trackH / 2) : 0;
          return (
            <View key={d.date} style={st.sfBarCol}>
              <Text
                style={[
                  st.sfBarNum,
                  { color: c, fontSize: 10 * fontScale },
                ]}
                numberOfLines={1}
              >
                {fmtWan(d.value)}
              </Text>
              <View
                style={st.sfBarTrack}
                onLayout={(e) => {
                  const h = e.nativeEvent.layout.height;
                  if (h > 0 && Math.abs(h - trackH) > 0.5) setTrackH(h);
                }}
              >
                {/* 中线 —— 原型 `.sf-bars span:before` */}
                <View style={st.sfBarAxis} />
                <View
                  style={[
                    positive ? st.sfBarFillUp : st.sfBarFillDown,
                    { height: barH },
                  ]}
                >
                {/**
                 * 渐变方向（严格对齐原型）：
                 *   `.sf-bars i.u { background:linear-gradient(180deg,var(--up),color-mix(in srgb,var(--up) 35%,transparent)) }`
                 *     → 180deg = 从上到下：**顶部实色 → 底部渐隐**
                 *   `.sf-bars i.d { background:linear-gradient(0deg,var(--down),color-mix(in srgb,var(--down) 35%,transparent)) }`
                 *     → 0deg = 从下到上：**底部实色 → 顶部渐隐**
                 *
                 * expo-linear-gradient 用 start/end 表达同样的方向：
                 *   上柱 start=(0,0) end=(0,1) → 顶部实色、底部渐隐
                 *   下柱 start=(0,1) end=(0,0) → 底部实色、顶部渐隐
                 *
                 * ⚠️ 早期实现下柱写反了（colors 反序），导致上下柱渐隐方向不一致。
                 */}
                  <LinearGradient
                    colors={[c, mixAlpha(c, 0.35)]}
                    start={{ x: 0, y: positive ? 0 : 1 }}
                    end={{ x: 0, y: positive ? 1 : 0 }}
                    style={StyleSheet.absoluteFill}
                  />
                </View>
              </View>
              <Text style={[st.sfBarDate, { color: '#A3ABBA', fontSize: 10 * fontScale }]}>
                {d.date}
              </Text>
            </View>
          );
        })}
      </View>

      {/* ---------- 流入和流出 ---------- */}
      {/* 原型 `49_资金流向...html:17`：`<div class="sec-h" style="padding-top:18px">` */}
      <View style={[st.secH, st.secHTop18]}>
        <SecTitle title="流入和流出" fontScale={fontScale} />
        <Text style={[st.secSmall, { color: colors.t3, fontSize: 11 * fontScale }]}>
          单位：元
        </Text>
      </View>

      <View style={st.sfTable}>
        <View style={[st.sfRow, st.sfRowHead]}>
          <Text style={[st.sfCellLabel, { color: '#98A1B2', fontSize: 11 * fontScale }]}>类型</Text>
          <Text style={[st.sfCellNum, { color: '#98A1B2', fontSize: 11 * fontScale }]}>流入</Text>
          <View style={st.sfCellBar} />
          <Text style={[st.sfCellNum, { color: '#98A1B2', fontSize: 11 * fontScale }]}>流出</Text>
          <Text style={[st.sfCellNum, { color: '#98A1B2', fontSize: 11 * fontScale }]}>净额</Text>
        </View>

        {orderTypes.map((t) => {
          const net = t.inflow - t.outflow;
          const c = net >= 0 ? up : down;
          return (
            <View key={t.label} style={st.sfRow}>
              <Text style={[st.sfCellLabel, { color: colors.t1, fontSize: 12.5 * fontScale }]}>
                {t.label}
              </Text>
              <Text style={[st.sfCellNum, { color: up, fontSize: 12.5 * fontScale }]}>
                {fmtWan(t.inflow)}
              </Text>
              <View style={st.sfCellBar}>
                {/**
                 * 原型 `.sf-bb i { height:100% }`，宽度为内联 `style="width:X%"`，
                 * X = 数值 / (2 × maxType)：
                 *   超大单 3044.70 / (2 × 3506.99) = 43.409% ✓
                 * `i.u` 带 `margin-left:auto` → 整对条形在栏内**右对齐**。
                 */}
                <View
                  style={[st.sfBarUp, { flex: t.inflow / (2 * maxType), backgroundColor: up }]}
                />
                <View style={[st.sfBarDown, { flex: t.outflow / (2 * maxType), backgroundColor: down }]} />
              </View>
              <Text style={[st.sfCellNum, { color: down, fontSize: 12.5 * fontScale }]}>
                {fmtWan(t.outflow)}
              </Text>
              <Text style={[st.sfCellNum, { fontSize: 12.5 * fontScale }]}>
                <Text style={{ color: c, fontWeight: '600' }}>
                  {net >= 0 ? '+' : ''}
                  {fmtWan(net).replace(/^-/, '-')}
                </Text>
              </Text>
            </View>
          );
        })}

        <View style={[st.sfRow, st.sfRowSum]}>
          <Text style={[st.sfCellLabel, { color: colors.t1, fontSize: 12.5 * fontScale, fontWeight: '600' }]}>
            合计
          </Text>
          <Text style={[st.sfCellNum, { color: up, fontSize: 12.5 * fontScale, fontWeight: '600' }]}>
            {fmtWan(sumIn)}
          </Text>
          <View style={st.sfCellBar} />
          <Text style={[st.sfCellNum, { color: down, fontSize: 12.5 * fontScale, fontWeight: '600' }]}>
            {fmtWan(sumOut)}
          </Text>
          <Text style={[st.sfCellNum, { fontSize: 12.5 * fontScale }]}>
            <Text style={{ color: sumIn - sumOut >= 0 ? up : down, fontWeight: '600' }}>
              {sumIn - sumOut >= 0 ? '+' : ''}
              {fmtWan(sumIn - sumOut)}
            </Text>
          </Text>
        </View>
      </View>

      {/* ---------- 成交统计 ---------- */}
      {/* 原型 `49_资金流向...html:21`：`<div class="sec-h" style="padding-top:18px">` */}
      <View style={[st.secH, st.secHTop18]}>
        <SecTitle title="成交统计" fontScale={fontScale} />
        <Text style={[st.secSmall, { color: colors.t3, fontSize: 11 * fontScale }]}>
          今日
        </Text>
      </View>

      {/**
       * 成交统计 `.sf-st { display:grid; grid-template-columns:repeat(3,1fr); gap:12px 8px; padding:4px 16px }`
       * —— 3 列、列间距 8px、行间距 12px。RN 用两个 flex 行实现等效网格。
       */}
      <View style={st.sfSt}>
        {[
          { label: '成交量', value: stats.volume },
          { label: '成交额', value: stats.amount },
          { label: '换手率', value: stats.turnover },
          { label: '均价', value: stats.avg },
          { label: '主动买入', value: stats.activeBuy },
          { label: '主动卖出', value: stats.activeSell },
        ].reduce<{ label: string; value: string }[][]>((rows, it, i) => {
          const r = Math.floor(i / 3);
          if (!rows[r]) rows[r] = [];
          rows[r].push(it);
          return rows;
        }, []).map((row, ri) => (
          <View key={`row-${ri}`} style={st.sfStRow}>
            {row.map((it) => (
              <View key={it.label} style={st.sfStItem}>
                <Text style={[st.sfStLabel, { color: '#98A1B2', fontSize: 11 * fontScale }]}>
                  {it.label}
                </Text>
                <Text style={[st.sfStValue, { color: colors.t1, fontSize: 14 * fontScale }]}>
                  {it.value}
                </Text>
              </View>
            ))}
          </View>
        ))}
      </View>

      <View style={st.sfRatio}>
        <Text style={[st.sfRatioText, { color: up, fontSize: 11.5 * fontScale }]}>
          买 {buyPct.toFixed(1)}%
        </Text>
        <View style={st.sfRatioTrack}>
          <View style={{ flex: buyVal, backgroundColor: up }} />
          <View style={{ flex: sellVal, backgroundColor: down }} />
        </View>
        <Text style={[st.sfRatioText, { color: down, fontSize: 11.5 * fontScale }]}>
          卖 {(100 - buyPct).toFixed(1)}%
        </Text>
      </View>

      <Text
        style={[
          st.fnote,
          { backgroundColor: colors.tint, color: colors.ink, fontSize: 11.5 * fontScale },
        ]}
      >
        成交单量口径：超大单 ≥ 100 万、大单 20~100 万、中单 4~20 万、小单 &lt; 4 万
      </Text>
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 工具
 * ------------------------------------------------------------------ */

/** 万元格式化：1234.56万 / -327.39万 */
function fmtWan(v: number): string {
  const abs = Math.abs(v);
  const s = abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${v < 0 ? '-' : ''}${s}万`;
}

/** 与背景色混合（近似 `color-mix(in srgb, c 55%, #fff)`） */
function mixLight(color: string, bg: string): string {
  const parse = (c: string) => {
    const hex = c.replace('#', '');
    if (hex.length !== 6) return { r: 255, g: 255, b: 255 };
    return {
      r: parseInt(hex.slice(0, 2), 16),
      g: parseInt(hex.slice(2, 4), 16),
      b: parseInt(hex.slice(4, 6), 16),
    };
  };
  const a = parse(color);
  const b = parse(bg);
  const m = (x: number, y: number) => Math.round(x * 0.55 + y * 0.45);
  return `#${[m(a.r, b.r), m(a.g, b.g), m(a.b, b.b)]
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')}`;
}

/**
 * 与透明色混合（近似 `color-mix(in srgb, c 35%, transparent)`）
 * 用于 `.sf-bars i.u / i.d` 的柱体渐变尾色。
 */
function mixAlpha(color: string, alpha: number): string {
  const hex = color.replace('#', '');
  if (hex.length !== 6) return color;
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/* ------------------------------------------------------------------ *
 * 样式
 * ------------------------------------------------------------------ */

const st = StyleSheet.create({
  /** 原型 `.sf-top { display:flex; align-items:center; gap:18px; padding:6px 16px 4px }` */
  sfTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    paddingTop: 6,
    paddingBottom: 4,
    paddingHorizontal: 16,
  },
  sfPieWrap: { width: 118, height: 118, alignItems: 'center', justifyContent: 'center' },
  sfPieCenter: {
    position: 'absolute',
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sfPieLabel: { marginBottom: 2 },
  sfPieValue: { fontWeight: '700' },
  sfLg: { flex: 1, gap: 8 },
  sfLgItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sfLgDot: { width: 8, height: 8, borderRadius: 2 },
  sfLgText: {},
  sfLgValue: { marginLeft: 'auto', fontWeight: '600' },

  sfSub: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4 },
  /** 原型 `.sf-bars { display:grid; grid-template-columns:repeat(5,1fr); gap:8px; padding:0 16px; height:120px }` */
  sfBars: { flexDirection: 'row', height: 120, paddingHorizontal: 16, gap: 8 },
  sfBarCol: { flex: 1, alignItems: 'center' },
  /** 原型 `.sf-bars em { font-size:10px; height:14px }` */
  sfBarNum: { height: 14, textAlign: 'center' },
  /** 原型 `.sf-bars span { flex:1; width:14px; position:relative }` */
  sfBarTrack: {
    flex: 1,
    width: 14,
    position: 'relative',
  },
  /** 原型 `.sf-bars span:before { left:-10px; right:-10px; top:50%; height:1px; background:rgba(120,135,165,.2) }` */
  sfBarAxis: {
    position: 'absolute',
    left: -10,
    right: -10,
    top: '50%',
    height: 1,
    backgroundColor: 'rgba(120,135,165,0.2)',
  },
  /** 原型 `.sf-bars i { position:absolute; left:0; width:14px; max-height:50%; border-radius:3px }` */
  sfBarFillUp: {
    position: 'absolute',
    left: 0,
    bottom: '50%',
    width: 14,
    borderRadius: 3,
    overflow: 'hidden',
  },
  sfBarFillDown: {
    position: 'absolute',
    left: 0,
    top: '50%',
    width: 14,
    borderRadius: 3,
    overflow: 'hidden',
  },
  /**
   * 原型 `.sf-bars small { font-size:10px; color:#A3ABBA; margin-top:4px }`
   *
   * 原型实测：`.sf-bars` 总高 120px，`em` 高 14px，`small` 行高 15px + margin-top 4px，
   * 所以轨道 `span` 高 = 120 - 14 - 15 - 4 = **87px**。
   * RN 默认 10px 文字行高为 14px，会让轨道变成 88px —— 这里显式指定 lineHeight:15 对齐。
   */
  sfBarDate: { marginTop: 4, lineHeight: 15 },

  /**
   * `.sec-h { display:flex; align-items:center; justify-content:space-between; padding:12px 14px 8px }`
   *   （components.css:474 —— 最终生效值）
   * `.sec-h b { font-size:14px; font-weight:600; padding-left:12px; position:relative }`
   * `.sec-h b:before { content:""; position:absolute; left:0; top:3px; bottom:3px; width:3px;
   *                    border-radius:2px; background:var(--acg) }`
   * `.sec-h small { color:var(--t3); font-size:11px }`
   */
  secH: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 8,
  },
  /**
   * 原型 `49_资金流向...html:17 / :21` 的第 2、3 个 `.sec-h` 带内联
   * `style="padding-top:18px"`（与第 1 个的 12px 不同）。
   */
  secHTop18: { paddingTop: 18 },
  secTitleWrap: { flexDirection: 'row', alignItems: 'center' },
  /**
   * 原型 `.sec-h b:before { content:""; position:absolute; left:0; top:3px; bottom:3px;
   *   width:3px; border-radius:2px; background:var(--acg) }`
   *
   * 原型 `.sec-h b` 的实测盒高为 20px，`top:3px / bottom:3px` → 竖条高 **14px**。
   * 竖条右边缘到标题文字左边缘的间距 = 12px(padding-left) - 3px(竖条宽) = **9px**。
   */
  secBar: { width: 3, borderRadius: 2, height: 14, marginRight: 9 },
  /** `.sec-h b { font-size:14px; font-weight:600; padding-left:12px }` */
  secTitle: { fontSize: 14, fontWeight: '600' },
  /** `.sec-h small { color:var(--t3); font-size:11px }` */
  secSmall: { fontSize: 11 },

  /**
   * 流入和流出表格 —— 对应原型 `.sf-tb` / `.sf-r`
   *   `.sf-tb { padding:0 16px }`
   *   `.sf-r { display:grid; grid-template-columns:.8fr 1fr 1.2fr 1fr 1fr; gap:6px;
   *            align-items:center; padding:9px 0; font-size:12.5px;
   *            border-top:1px solid rgba(120,135,165,.08) }`
   *   `.sf-r>span:not(:first-child):not(.sf-bb){ text-align:right }`
   *   `.sf-hd { border-top:0; font-size:11px; color:#98A1B2 }`
   *   `.sf-sum { font-weight:600 }`
   *   `.sf-bb { display:flex; height:6px; justify-content:center }`
   *   `.sf-bb i { height:100% }`
   *   `.sf-bb i.u { margin-left:auto; background:var(--up); border-radius:3px 0 0 3px }`
   *   `.sf-bb i.d { background:var(--down); border-radius:0 3px 3px 0 }`
   *
   * 宽度换算（原型实测反推）：
   *   栏宽比例 `.8 / 1 / 1.2 / 1 / 1`，gap 6px。
   *   条形宽度百分比 = 数值 / (2 × maxType)，其中 maxType = 所有行中
   *   单侧最大值（原型实测：3044.70/7013.98 = 43.409% ✓）。
   *   `i.u` 的 `margin-left:auto` 使整对条形**右对齐**于第三栏。
   */
  sfTable: { paddingHorizontal: 16 },
  sfRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 9,
    borderTopWidth: 1,
    borderTopColor: 'rgba(120,135,165,0.08)',
  },
  /** 表头行 `.sf-hd { border-top:0 }` */
  sfRowHead: { borderTopWidth: 0 },
  sfRowSum: {},
  /** 第一栏：`.8fr` */
  sfCellLabel: { flex: 0.8, flexBasis: 0 },
  /** 数值栏：`1fr`（右对齐） */
  sfCellNum: { flex: 1, flexBasis: 0, textAlign: 'right' },
  /** 条形栏：`1.2fr` */
  sfCellBar: { flex: 1.2, flexBasis: 0, flexDirection: 'row', height: 6 },
  /** `.sf-bb i.u { margin-left:auto; border-radius:3px 0 0 3px }` */
  sfBarUp: { height: 6, marginLeft: 'auto', borderTopLeftRadius: 3, borderBottomLeftRadius: 3 },
  /** `.sf-bb i.d { border-radius:0 3px 3px 0 }` */
  sfBarDown: { height: 6, borderTopRightRadius: 3, borderBottomRightRadius: 3 },

  /** 成交统计 `.sf-st { display:grid; grid-template-columns:repeat(3,1fr); gap:12px 8px; padding:4px 16px }` */
  sfSt: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 14,
  },
  /** 每行 3 列，列间 gap 8px —— 用两个 flex 行实现等效的 `repeat(3,1fr)` */
  sfStRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  sfStItem: { flex: 1, flexBasis: 0 },
  sfStLabel: { marginBottom: 2 },
  sfStValue: { fontWeight: '600' },

  /** `.sf-ratio { display:flex; align-items:center; gap:8px; padding:12px 16px 0; font-size:11.5px; font-weight:600 }` */
  sfRatio: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  sfRatioText: { fontWeight: '600' },
  /** `.sf-ratio div { flex:1; display:flex; height:6px; border-radius:3px; overflow:hidden; gap:2px }` */
  sfRatioTrack: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    flexDirection: 'row',
    gap: 2,
  },

  /** `.fnote { margin:12px 14px 14px; padding:8px 12px; border-radius:10px; background:var(--tint); color:var(--ink); font-size:11.5px; line-height:1.5 }` */
  fnote: {
    marginTop: 12,
    marginHorizontal: 14,
    marginBottom: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    fontSize: 11.5,
    lineHeight: 17.25,
  },
});
