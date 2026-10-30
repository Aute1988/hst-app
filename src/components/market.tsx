import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '../theme/ThemeContext';
import { FONT_SIZE } from '../theme/tokens';
import { QUOTES } from '../data/quotes';
import { fx, sign, fmtPercent, direction } from '../utils/format';

/* ------------------------------------------------------------------ *
 * 指数卡 —— 对应原型 `.icard`
 * ------------------------------------------------------------------ */

export function IndexCard({
  code,
  onPress,
  width,
}: {
  code: string;
  onPress?: () => void;
  width?: number | string;
}) {
  const { colors, up, down, fontScale } = useTheme();
  const q = QUOTES[code];
  if (!q) return null;

  const change = q.p - q.prev;
  const pct = (change / q.prev) * 100;
  const dir = direction(change);
  const c = dir === 'up' ? up : dir === 'down' ? down : colors.t3;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        st.card,
        {
          width: width ?? '31%',
          backgroundColor: colors.card,
          shadowColor: '#101048',
          shadowOpacity: 0.06,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 4 },
          elevation: 2,
        },
        pressed && { opacity: 0.85 },
      ]}
    >
      <Text
        numberOfLines={1}
        style={[st.cardName, { color: colors.t1, fontSize: FONT_SIZE.body * fontScale }]}
      >
        {q.name}
      </Text>
      <Text
        style={[
          st.cardPrice,
          { color: c, fontSize: FONT_SIZE.headline * fontScale, fontVariant: ['tabular-nums'] },
        ]}
      >
        {fx(q.p, q.d)}
      </Text>
      <Text
        style={[
          st.cardChange,
          { color: c, fontSize: FONT_SIZE.body * fontScale, fontVariant: ['tabular-nums'] },
        ]}
      >
        {sign(change)}
        {fx(change, q.d)} {fmtPercent(pct)}
      </Text>
    </Pressable>
  );
}

/* ------------------------------------------------------------------ *
 * 行情行 —— 对应原型 `.srow`
 * ------------------------------------------------------------------ */

export function StockRow({
  code,
  onPress,
  onAddWatch,
  watched,
  showAdd,
}: {
  code: string;
  onPress?: () => void;
  onAddWatch?: () => void;
  watched?: boolean;
  showAdd?: boolean;
}) {
  const { colors, up, down, fontScale } = useTheme();
  const q = QUOTES[code];
  if (!q) return null;

  const change = q.p - q.prev;
  const pct = (change / q.prev) * 100;
  const dir = direction(change);
  const c = dir === 'up' ? up : dir === 'down' ? down : colors.t3;

  const mkBg = q.mkt === 'CN' ? '#F0912C' : q.mkt === 'HK' ? '#E5484D' : '#3E7BF2';

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        st.row,
        { backgroundColor: colors.card, borderBottomColor: colors.line },
        pressed && { opacity: 0.7 },
      ]}
    >
      <View style={st.rowName}>
        <Text style={[st.rowTitle, { color: colors.t1, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
          {q.name}
        </Text>
        <View style={st.rowMeta}>
          <Text style={[st.mkTag, { backgroundColor: mkBg, fontSize: 10 * fontScale }]}>
            {q.mkt}
          </Text>
          <Text style={[st.rowCode, { color: colors.t3, fontSize: FONT_SIZE.caption * fontScale }]}>
            {q.code}
          </Text>
        </View>
      </View>

      <Text
        style={[
          st.rowPrice,
          { color: c, fontSize: FONT_SIZE.title * fontScale, fontVariant: ['tabular-nums'] },
        ]}
      >
        {fx(q.p, q.d)}
      </Text>

      <Text
        style={[
          st.rowPct,
          { color: c, fontSize: FONT_SIZE.bodyLg * fontScale, fontVariant: ['tabular-nums'] },
        ]}
      >
        {fmtPercent(pct)}
      </Text>

      {showAdd ? (
        <Pressable
          onPress={onAddWatch}
          hitSlop={8}
          style={[st.addBtn, { borderColor: watched ? colors.line : colors.ac }]}
        >
          <Text
            style={[
              st.addBtnText,
              { color: watched ? colors.t3 : colors.ac, fontSize: FONT_SIZE.body * fontScale },
            ]}
          >
            {watched ? '✓' : '+'}
          </Text>
        </Pressable>
      ) : null}
    </Pressable>
  );
}

/* ------------------------------------------------------------------ *
 * 指数行情条（滚动）—— 对应原型 `.ticker`
 * ------------------------------------------------------------------ */

export function Ticker({ codes }: { codes: string[] }) {
  const { colors, up, down, fontScale } = useTheme();
  const doubled = [...codes, ...codes];

  return (
    <View style={[st.ticker, { backgroundColor: colors.tint, borderTopColor: colors.line }]}>
      <View style={st.tickerInner}>
        {doubled.map((code, i) => {
          const q = QUOTES[code];
          if (!q) return null;
          const change = q.p - q.prev;
          const pct = (change / q.prev) * 100;
          const dir = direction(change);
          const c = dir === 'up' ? up : dir === 'down' ? down : colors.t3;
          return (
            <View key={`${code}-${i}`} style={[st.tkItem, { borderRightColor: colors.line }]}>
              <Text style={[st.tkName, { color: colors.t3, fontSize: FONT_SIZE.caption * fontScale }]}>
                {q.name}
              </Text>
              <Text
                style={[
                  st.tkPrice,
                  { color: c, fontSize: FONT_SIZE.body * fontScale, fontVariant: ['tabular-nums'] },
                ]}
              >
                {fx(q.p, q.d)}
              </Text>
              <Text
                style={[
                  st.tkPct,
                  { color: c, fontSize: FONT_SIZE.caption * fontScale, fontVariant: ['tabular-nums'] },
                ]}
              >
                {fmtPercent(pct)}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 涨跌分布柱状图 —— 对应原型 `.bars` + `.blabels`
 * ------------------------------------------------------------------ */

export function DistributionChart({
  items,
}: {
  items: { label: string; count: number }[];
}) {
  const { colors, up, down, fontScale } = useTheme();
  const max = Math.max(...items.map((i) => i.count), 1);
  const half = Math.floor(items.length / 2);

  return (
    <View style={st.distWrap}>
      <View style={st.bars}>
        {items.map((item, i) => {
          const isUp = i < half;
          const isDown = i > half;
          const c = isUp ? up : isDown ? down : colors.t3;
          const h = Math.max(6, (item.count / max) * 140);
          return (
            <View key={item.label} style={st.barCol}>
              <Text style={[st.barNum, { color: c, fontSize: FONT_SIZE.caption * fontScale }]}>
                {item.count}
              </Text>
              <View style={[st.barFill, { height: h, backgroundColor: c }]} />
            </View>
          );
        })}
      </View>
      <View style={[st.blabels, { borderTopColor: colors.line }]}>
        {items.map((item) => (
          <Text
            key={item.label}
            numberOfLines={1}
            style={[st.blabel, { color: colors.t3, fontSize: 10 * fontScale }]}
          >
            {item.label}
          </Text>
        ))}
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 行业板块 —— 对应原型 `.ind`
 * ------------------------------------------------------------------ */

export function SectorRow({
  name,
  change,
  leader,
  leaderChange,
}: {
  name: string;
  change: number;
  leader: string;
  leaderChange: number;
}) {
  const { colors, up, down, fontScale } = useTheme();
  const c = change >= 0 ? up : down;
  const lc = leaderChange >= 0 ? up : down;

  return (
    <View style={st.sectorItem}>
      <Text style={[st.sectorName, { color: colors.t1, fontSize: FONT_SIZE.title * fontScale }]}>
        {name}
      </Text>
      <Text style={[st.sectorPct, { color: c, fontSize: FONT_SIZE.headline * fontScale }]}>
        {fmtPercent(change)}
      </Text>
      <Text style={[st.sectorLeader, { color: colors.t3, fontSize: FONT_SIZE.body * fontScale }]}>
        {leader}
        <Text style={{ color: lc }}>{fmtPercent(leaderChange)}</Text>
      </Text>
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 迷你走势线 —— 对应原型 `spark()`
 * ------------------------------------------------------------------ */

export function Sparkline({
  code,
  width = 60,
  height = 24,
}: {
  code: string;
  width?: number;
  height?: number;
}) {
  const { up, down } = useTheme();
  const q = QUOTES[code];
  if (!q) return null;

  const change = q.p - q.prev;
  const c = change >= 0 ? up : down;

  // 基于演示数据生成确定性走势
  const points: number[] = [];
  const seed = q.code.charCodeAt(0) + q.code.length;
  for (let i = 0; i < 16; i += 1) {
    const wave = Math.sin((i + seed) * 0.9) * 0.5 + Math.sin((i + seed) * 0.37) * 0.5;
    points.push(wave * (0.4 + Math.abs(change) / Math.max(q.prev, 1) * 8));
  }
  // 末端收敛到当前涨跌
  points[points.length - 1] = (change / q.prev) * 8;

  const max = Math.max(...points.map(Math.abs), 0.5);
  const step = width / (points.length - 1);
  const d = points
    .map((p, i) => {
      const x = i * step;
      const y = height / 2 - (p / max) * (height / 2 - 2);
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <View style={{ width, height }}>
      <Svg width={width} height={height}>
        <Path d={d} stroke={c} strokeWidth={1.5} fill="none" strokeLinejoin="round" />
      </Svg>
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 样式
 * ------------------------------------------------------------------ */

const st = StyleSheet.create({
  card: {
    borderRadius: 6,
    paddingVertical: 10,
    paddingHorizontal: 2,
    alignItems: 'center',
    marginRight: 8,
  },
  cardName: {
    width: '100%',
    textAlign: 'center',
  },
  cardPrice: {
    fontWeight: '700',
    marginVertical: 2,
  },
  cardChange: {
    fontWeight: '400',
  },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowName: {
    flex: 1,
    minWidth: 0,
  },
  rowTitle: {
    fontWeight: '500',
  },
  rowMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
    gap: 4,
  },
  mkTag: {
    color: '#FFFFFF',
    fontWeight: '600',
    lineHeight: 14,
    paddingHorizontal: 3,
    borderRadius: 2,
    overflow: 'hidden',
  },
  rowCode: {
    fontVariant: ['tabular-nums'],
  },
  rowPrice: {
    width: 96,
    textAlign: 'right',
    fontWeight: '600',
  },
  rowPct: {
    width: 86,
    marginLeft: 12,
    textAlign: 'center',
  },
  addBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 14,
  },
  addBtnText: {
    fontWeight: '600',
  },

  ticker: {
    height: 40,
    borderTopWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  tickerInner: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  tkItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  tkName: {},
  tkPrice: {
    fontWeight: '600',
  },
  tkPct: {
    fontStyle: 'italic',
  },

  distWrap: {
    paddingHorizontal: 12,
    paddingTop: 10,
  },
  bars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    height: 180,
    gap: 6,
  },
  barCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    height: '100%',
  },
  barNum: {
    marginBottom: 3,
  },
  barFill: {
    width: '100%',
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
  },
  blabels: {
    flexDirection: 'row',
    gap: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 4,
    marginTop: 2,
  },
  blabel: {
    flex: 1,
    textAlign: 'center',
  },

  sectorItem: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 4,
  },
  sectorName: {
    fontWeight: '500',
  },
  sectorPct: {
    fontWeight: '700',
    marginVertical: 2,
  },
  sectorLeader: {},
});
