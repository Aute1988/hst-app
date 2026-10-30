import React, { useMemo } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Svg, { Path, Line, Rect } from 'react-native-svg';
import { useTheme } from '../theme/ThemeContext';
import { FONT_SIZE } from '../theme/tokens';
import { NavBar, Block, SectionHeader } from '../components/ui';
import { QUOTES } from '../data/quotes';
import { useAppStore } from '../store/useAppStore';
import { fx, sign, fmtPercent, direction } from '../utils/format';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Rt = RouteProp<RootStackParamList, 'Detail'>;

const PERIODS = ['分时', '五日', '日K', '周K', '月K'];

/** 生成确定性 K 线数据 */
function genCandles(base: number, count: number, seed: number) {
  const out: { o: number; h: number; l: number; c: number }[] = [];
  let prev = base;
  for (let i = 0; i < count; i += 1) {
    const wave = Math.sin((i + seed) * 0.7) * 0.008 + Math.sin((i + seed) * 0.23) * 0.012;
    const o = prev;
    const c = o * (1 + wave);
    const h = Math.max(o, c) * (1 + 0.004 + Math.abs(wave) * 0.3);
    const l = Math.min(o, c) * (1 - 0.004 - Math.abs(wave) * 0.3);
    out.push({ o, h, l, c });
    prev = c;
  }
  return out;
}

/** 迷你走势图 */
function TrendChart({ code }: { code: string }) {
  const { colors, up, down } = useTheme();
  const q = QUOTES[code];
  if (!q) return null;

  const change = q.p - q.prev;
  const c = change >= 0 ? up : down;
  const pts = genCandles(q.prev, 40, q.code.charCodeAt(0));
  const prices = pts.flatMap((p) => [p.h, p.l]);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const span = max - min || 1;
  const W = 320;
  const H = 160;
  const pad = 8;

  const x = (i: number) => (i / (pts.length - 1)) * W;
  const y = (p: number) => pad + (1 - (p - min) / span) * (H - pad * 2);

  const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(p.c).toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L${W} ${H} L0 ${H} Z`;

  return (
    <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
      <Path d={areaPath} fill={c} opacity={0.12} />
      <Path d={linePath} stroke={c} strokeWidth={1.6} fill="none" strokeLinejoin="round" />
      {/* 昨收基准线 */}
      <Line
        x1={0}
        y1={y(q.prev)}
        x2={W}
        y2={y(q.prev)}
        stroke={colors.t3}
        strokeWidth={0.8}
        strokeDasharray="3 3"
      />
    </Svg>
  );
}

/** K 线图 */
function CandleChart({ code }: { code: string }) {
  const { up, down } = useTheme();
  const q = QUOTES[code];
  if (!q) return null;

  const pts = genCandles(q.prev, 24, q.code.charCodeAt(1));
  const prices = pts.flatMap((p) => [p.h, p.l]);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const span = max - min || 1;
  const W = 320;
  const H = 180;
  const pad = 8;
  const bw = W / pts.length;

  const y = (p: number) => pad + (1 - (p - min) / span) * (H - pad * 2);

  return (
    <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
      {pts.map((p, i) => {
        const rise = p.c >= p.o;
        const c = rise ? up : down;
        const cx = i * bw + bw / 2;
        return (
          <React.Fragment key={i}>
            <Line x1={cx} y1={y(p.h)} x2={cx} y2={y(p.l)} stroke={c} strokeWidth={1} />
            <Rect
              x={cx - bw * 0.3}
              y={y(Math.max(p.o, p.c))}
              width={bw * 0.6}
              height={Math.max(1, Math.abs(y(p.o) - y(p.c)))}
              fill={c}
            />
          </React.Fragment>
        );
      })}
    </Svg>
  );
}

export function DetailScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Rt>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, up, down } = useTheme();
  const [period, setPeriod] = React.useState('分时');

  const code = route.params.code;
  const q = QUOTES[code];

  const watchlist = useAppStore((s) => s.watchlist);
  const toggleWatch = useAppStore((s) => s.toggleWatch);

  const change = q ? q.p - q.prev : 0;
  const pct = q ? (change / q.prev) * 100 : 0;
  const dir = direction(change);
  const c = dir === 'up' ? up : dir === 'down' ? down : colors.t3;
  const watched = watchlist.includes(code);

  /** 指数成分股（演示） */
  const constituents = useMemo(() => {
    if (!q?.idx) return [];
    const all = Object.keys(QUOTES).filter((k) => !QUOTES[k].idx && QUOTES[k].mkt === q.mkt);
    return all.slice(0, 5);
  }, [q]);

  if (!q) {
    return (
      <View style={[st.root, { backgroundColor: colors.bg }]}>
        <NavBar title="详情" onBack={() => navigation.goBack()} />
      </View>
    );
  }

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top }}>
        <NavBar title={q.name} onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 80 }}
        showsVerticalScrollIndicator={false}
      >
        {/* 价格区 */}
        <Block style={st.priceBlock}>
          <View style={st.priceRow}>
            <Text
              style={[
                st.price,
                { color: c, fontSize: FONT_SIZE.display * 0.8, fontVariant: ['tabular-nums'] },
              ]}
            >
              {fx(q.p, q.d)}
            </Text>
            <View style={st.priceMeta}>
              <Text style={[st.change, { color: c, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
                {sign(change)}
                {fx(change, q.d)}
              </Text>
              <Text style={[st.change, { color: c, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
                {fmtPercent(pct)}
              </Text>
            </View>
          </View>

          <View style={st.grid4}>
            {[
              { label: '今开', value: fx(q.open ?? q.prev, q.d), color: colors.t1 },
              { label: '最高', value: fx(q.high ?? q.p, q.d), color: up },
              { label: '最低', value: fx(q.low ?? q.p, q.d), color: down },
              { label: '昨收', value: fx(q.prev, q.d), color: colors.t1 },
            ].map((it) => (
              <View key={it.label} style={st.grid4Item}>
                <Text style={[st.g4Label, { color: colors.t3, fontSize: FONT_SIZE.caption * fontScale }]}>
                  {it.label}
                </Text>
                <Text
                  style={[
                    st.g4Value,
                    { color: it.color, fontSize: FONT_SIZE.bodyLg * fontScale },
                  ]}
                >
                  {it.value}
                </Text>
              </View>
            ))}
          </View>

          <View style={st.grid4}>
            {[
              { label: '成交量', value: q.volume?.toLocaleString('en-US') ?? '-' },
              { label: '成交额', value: q.amount?.toLocaleString('en-US') ?? '-' },
              { label: '换手率', value: `${fx(q.turnover ?? 0)}%` },
              { label: '均价', value: fx(q.avg ?? q.p, q.d) },
            ].map((it) => (
              <View key={it.label} style={st.grid4Item}>
                <Text style={[st.g4Label, { color: colors.t3, fontSize: FONT_SIZE.caption * fontScale }]}>
                  {it.label}
                </Text>
                <Text
                  style={[
                    st.g4Value,
                    { color: colors.t1, fontSize: FONT_SIZE.bodyLg * fontScale },
                  ]}
                >
                  {it.value}
                </Text>
              </View>
            ))}
          </View>
        </Block>

        {/* 图表 */}
        <Block>
          <View style={st.periodRow}>
            {PERIODS.map((p) => {
              const active = p === period;
              return (
                <Pressable key={p} onPress={() => setPeriod(p)} style={st.periodItem}>
                  <Text
                    style={[
                      st.periodText,
                      {
                        color: active ? colors.ac : colors.t3,
                        fontSize: FONT_SIZE.bodyLg * fontScale,
                        fontWeight: active ? '600' : '400',
                      },
                    ]}
                  >
                    {p}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <View style={st.chartWrap}>
            {period === '分时' || period === '五日' ? (
              <TrendChart code={code} />
            ) : (
              <CandleChart code={code} />
            )}
          </View>
        </Block>

        {/* 资金流向 */}
        <Block>
          <SectionHeader title="资金流向" />
          <View style={st.flowRow}>
            {[
              { label: '超大单', value: 1286000, color: up },
              { label: '大单', value: 862400, color: up },
              { label: '中单', value: -324800, color: down },
              { label: '小单', value: -518200, color: down },
            ].map((f) => (
              <View key={f.label} style={st.flowItem}>
                <Text style={[st.flowLabel, { color: colors.t3, fontSize: FONT_SIZE.caption * fontScale }]}>
                  {f.label}
                </Text>
                <Text
                  style={[
                    st.flowValue,
                    { color: f.color, fontSize: FONT_SIZE.body * fontScale },
                  ]}
                >
                  {sign(f.value)}
                  {Math.abs(f.value).toLocaleString('en-US')}
                </Text>
              </View>
            ))}
          </View>
        </Block>

        {/* 成交统计 */}
        <Block>
          <SectionHeader title="成交统计" />
          <View style={st.statGrid}>
            {[
              { label: '成交量', value: q.volume?.toLocaleString('en-US') ?? '-' },
              { label: '成交额', value: q.amount?.toLocaleString('en-US') ?? '-' },
              { label: '换手率', value: `${fx(q.turnover ?? 0)}%` },
              { label: '均价', value: fx(q.avg ?? q.p, q.d) },
              { label: '主动买占比', value: '54.20%' },
              { label: '主动卖占比', value: '45.80%' },
            ].map((it) => (
              <View key={it.label} style={st.statItem}>
                <Text style={[st.statLabel, { color: colors.t3, fontSize: FONT_SIZE.caption * fontScale }]}>
                  {it.label}
                </Text>
                <Text style={[st.statValue, { color: colors.t1, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
                  {it.value}
                </Text>
              </View>
            ))}
          </View>
        </Block>

        {/* 指数成分股 */}
        {q.idx && constituents.length > 0 && (
          <Block>
            <SectionHeader title="指数成分股" extra="按涨跌幅排序" />
            {constituents.map((c2) => {
              const cq = QUOTES[c2];
              const cc = cq.p - cq.prev;
              const cp = (cc / cq.prev) * 100;
              const cdir = direction(cc);
              return (
                <Pressable
                  key={c2}
                  onPress={() => navigation.push('Detail', { code: c2 })}
                  style={({ pressed }) => [
                    st.compRow,
                    { borderBottomColor: colors.line },
                    pressed && { opacity: 0.7 },
                  ]}
                >
                  <Text style={[st.compName, { color: colors.t1, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
                    {cq.name}
                  </Text>
                  <Text
                    style={[
                      st.compPct,
                      {
                        color: cdir === 'up' ? up : cdir === 'down' ? down : colors.t3,
                        fontSize: FONT_SIZE.bodyLg * fontScale,
                      },
                    ]}
                  >
                    {fmtPercent(cp)}
                  </Text>
                </Pressable>
              );
            })}
          </Block>
        )}
      </ScrollView>

      {/* 底部操作栏 */}
      <View
        style={[
          st.bottomBar,
          {
            backgroundColor: colors.card,
            borderTopColor: colors.line,
            paddingBottom: insets.bottom,
          },
        ]}
      >
        <Pressable
          onPress={() => toggleWatch(code)}
          style={({ pressed }) => [st.bottomBtn, pressed && { opacity: 0.6 }]}
        >
          <Text style={[st.bottomBtnText, { color: watched ? colors.t3 : colors.ac, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
            {watched ? '已自选' : '加自选'}
          </Text>
        </Pressable>

        {!q.idx && (
          <>
            <Pressable
              onPress={() => navigation.navigate('Trade', { code, side: 'buy' })}
              style={({ pressed }) => [
                st.bottomAction,
                { backgroundColor: up },
                pressed && { opacity: 0.85 },
              ]}
            >
              <Text style={[st.bottomActionText, { color: '#FFFFFF' }]}>买入</Text>
            </Pressable>
            <Pressable
              onPress={() => navigation.navigate('Trade', { code, side: 'sell' })}
              style={({ pressed }) => [
                st.bottomAction,
                { backgroundColor: down },
                pressed && { opacity: 0.85 },
              ]}
            >
              <Text style={[st.bottomActionText, { color: '#FFFFFF' }]}>卖出</Text>
            </Pressable>
          </>
        )}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
  priceBlock: { padding: 16 },
  priceRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
  price: { fontWeight: '700' },
  priceMeta: { paddingBottom: 6, gap: 2 },
  change: { fontVariant: ['tabular-nums'] },
  grid4: { flexDirection: 'row', marginTop: 16 },
  grid4Item: { flex: 1 },
  g4Label: { marginBottom: 4 },
  g4Value: { fontWeight: '600', fontVariant: ['tabular-nums'] },
  periodRow: { flexDirection: 'row', paddingHorizontal: 12, paddingVertical: 8 },
  periodItem: { flex: 1, alignItems: 'center' },
  periodText: {},
  chartWrap: { paddingHorizontal: 8, paddingBottom: 12 },
  flowRow: { flexDirection: 'row', paddingVertical: 12, paddingBottom: 16 },
  flowItem: { flex: 1, alignItems: 'center' },
  flowLabel: { marginBottom: 5 },
  flowValue: { fontWeight: '600' },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingVertical: 12, paddingBottom: 16 },
  statItem: { width: '33.33%', paddingVertical: 8, paddingLeft: 16 },
  statLabel: { marginBottom: 4 },
  statValue: { fontWeight: '600' },
  compRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  compName: { fontWeight: '500' },
  compPct: { fontVariant: ['tabular-nums'] },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  bottomBtn: { paddingVertical: 10, paddingHorizontal: 12 },
  bottomBtnText: { fontWeight: '500' },
  bottomAction: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 11,
    borderRadius: 8,
  },
  bottomActionText: { fontWeight: '600', fontSize: FONT_SIZE.bodyLg },
});
