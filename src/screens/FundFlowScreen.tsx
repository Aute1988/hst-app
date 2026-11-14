/**
 * 资金流向 —— 对应原型 `组件/功能页/59_资金流向.html`
 *
 * 市场切换（A股 / 港股 / 美股）→ 周期切换（今日 / 5日 / 20日）
 * 内容：大盘主力净流入 + 累计走势 + 大盘指数 + 资金分布 + 行业板块 + 个股排行
 */
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Svg, { Path, Line, Defs, LinearGradient, Stop } from 'react-native-svg';
import { useTheme } from '../theme/ThemeContext';
import { NavBar } from '../components/ui';
import {FieldLabel, HBar, SegRow} from '../components/forms';
import { ScalePressable } from '../components/press';
import { ALL_QUOTES } from '../data/quotes';
import { useQuotesVersion } from '../hooks/useLiveQuotes';
import { fx, fxOrDash, fmtPercent, direction, calcChange } from '../utils/format';
import { cardShadowCss } from '../theme/shadows';
import { isAuditMode } from '../utils/audit';
import * as api from '../api';
import type { ApiFundFlow, ApiFundFlowRank } from '../api/types';
import type { RootStackParamList } from '../navigation/routes';
import type { MarketKey } from '../types/market';

type Nav = NativeStackNavigationProp<RootStackParamList>;

type Period = '今日' | '5日' | '20日';

const MK_OPTIONS: { label: string; value: MarketKey }[] = [
  { label: 'A股', value: 'CN' },
  { label: '港股', value: 'HK' },
  { label: '美股', value: 'US' },
];

const PERIOD_OPTIONS: { label: string; value: Period }[] = [
  { label: '今日', value: '今日' },
  { label: '5日', value: '5日' },
  { label: '20日', value: '20日' },
];

/**
 * ⚠️ **2026-11-12：周期不再做「倍数放大」**
 *
 * 之前有 `PERIOD_FACTOR = { 今日:1, 5日:3.2, 20日:7.6 }`，
 * 把**当日**的后端数值乘以 3.2 / 7.6 冒充「5 日 / 20 日」数据
 * ⇒ 显示的是**编造的数字**。
 *
 * ⇒ 后端 `/market/fund-flow` **只提供当日汇总**（无 period 参数）
 * ⇒ 5 日 / 20 日只能显示 `--` 并注明后端暂无该区间数据。
 */
const PERIOD_SUPPORTED: Period = '今日';

/**
 * ⚠️ **2026-11-12：已移除 `buildTrend()` 随机正弦曲线**
 *
 * 之前用 `Math.sin()` 合成「资金累计走势」曲线 ⇒ 完全是编造的数据。
 * 后端 `/market/fund-flow` 不提供日内累计序列 ⇒ 页面改为显示诚实提示。
 */

export function FundFlowScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, up, down } = useTheme();

  const [mk, setMk] = useState<MarketKey>('CN');
  const [period, setPeriod] = useState<Period>('今日');

  /**
   * ⚠️ **后端接入** —— 资金流向（`GET /market/fund-flow?market=`）。
   *
   * 后端实测返回真实数据（A股：主力净流入 -35.88 亿，流入 1136.51，流出 1172.4，
   * 分布 4 档，板块 1 条）。
   *
   * ⚠️ 后端的 `extra` 是**通用数组**（`[{label,value}]`），
   *   前端静态结构是 `northbound` / `marginChange` 两个具名字段
   *   ⇒ 按顺序映射（`extra[0]` → 北向/南向，`extra[1]` → 融资余额变动）。
   *
   * ⚠️ 审计模式跳过远端，避免污染静态基线。
   */
  const [remoteFlow, setRemoteFlow] = useState<ApiFundFlow | null>(null);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.market.fetchFundFlow(mk).then(
      (r) => {
        if (alive) setRemoteFlow(r);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [mk]);

  const flow = useMemo(() => {
    if (!remoteFlow) {
      /**
       * ⚠️ **2026-11-12：不再回退静态 `FUND_FLOW[mk]`**
       *
       * 之前这里 `if (!remoteFlow) return base;` ⇒ 后端请求失败 / 未返回时，
       * 页面显示的是**写死的演示资金流数据**（A股 -35.88 亿、流入 1136.51 …）。
       *
       * ⇒ 现在返回 `null` ⇒ 页面显示**诚实空状态**。
       */
      return null;
    }
    return {
      name: remoteFlow.name || mk,
      cur: remoteFlow.cur || '',
      net: remoteFlow.net,
      inflow: remoteFlow.inflow,
      outflow: remoteFlow.outflow,
      northbound: remoteFlow.extra?.[0]?.value ?? 0,
      marginChange: remoteFlow.extra?.[1]?.value ?? 0,
      distribution: remoteFlow.distribution ?? [],
      sectors: remoteFlow.sectors ?? [],
    };
  }, [mk, remoteFlow]);

  /**
   * ⚠️ **2026-11-12：周期不再做「倍数放大」**
   *
   * 后端 `/market/fund-flow` 只提供**当日**汇总 ⇒
   * 只有「今日」有真实数据；「5 日 / 20 日」显示 `--`（诚实空状态）。
   */
  const factor = 1;
  /** 当前周期后端是否有数据 */
  const hasPeriod = period === PERIOD_SUPPORTED;

  /**
   * ⚠️ **后端接入** —— 资金流向排行（`GET /market/fund-flow/ranking`）。
   *
   * `type=index` → 大盘指数主力净流入；`type=stock` → 个股主力净流入。
   * 后端实测 `index` 返回 1 条（SH 上证指数，80.02）。
   *
   * ⚠️ 审计模式跳过远端，避免污染静态基线。
   */
  const [rankIndex, setRankIndex] = useState<ApiFundFlowRank[]>([]);
  const [rankStock, setRankStock] = useState<ApiFundFlowRank[]>([]);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.market.fetchFundFlowRanking(mk, 'index').then(
      (r) => {
        if (alive) setRankIndex(r ?? []);
      },
      () => {},
    );
    api.market.fetchFundFlowRanking(mk, 'stock').then(
      (r) => {
        if (alive) setRankStock(r ?? []);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [mk]);

  /** ⚠️ **行情版本号** —— 后端真实价原地覆盖静态表 ⇒ memo 需依赖它 */
  const quotesVersion = useQuotesVersion();

  /**
   * 大盘指数列表 —— **纯后端**（`GET /market/fund-flow/ranking?type=index`）。
   *
   * ⚠️ 之前回退静态 `INDEX_FLOW[mk]`（演示用的假净流入数据）。
   */
  const indexFlowList = useMemo(() => {
    return rankIndex.map((r) => ({
      code: r.code,
      main: r.main,
    }));
  }, [mk, rankIndex, quotesVersion]);

  /**
   * 个股主力净流入列表 —— **纯后端**（`GET /market/fund-flow/ranking?type=stock`）。
   *
   * ⚠️ 之前回退静态 `STOCK_FLOW[mk]`（演示用的假净流入数据）。
   */
  const stockFlowList = useMemo(() => {
    return rankStock.map((r) => ({
      code: r.code,
      main: r.main,
    }));
  }, [mk, rankStock, quotesVersion]);
  const net = (flow?.net ?? 0) * factor;
  const netColor = net >= 0 ? up : down;

  /**
   * ⚠️ **2026-11-12：走势曲线不再用随机正弦曲线伪造**
   *
   * 之前 `buildTrend(seed)` 用 `Math.sin()` 合成一条「资金累计走势」曲线
   * ⇒ 页面上那条漂亮的日内曲线是**完全编造**的。
   *
   * ⇒ 后端 `/market/fund-flow` **不提供日内累计序列** ⇒
   *    现在显示诚实提示（无数据），不再画假曲线。
   */
  const hasTrend = false;

  const distMax = Math.max(...(flow?.distribution ?? []).map((d) => Math.abs(d.value)), 1);
  const sectorMax = Math.max(...(flow?.sectors ?? []).map((s) => Math.abs(s.value)), 1);

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar
          title={`${flow?.name ?? MK_OPTIONS.find((o) => o.value === mk)?.label ?? ''}资金流向`}
          onBack={() => navigation.goBack()}
        />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
      >
        {/* 市场 + 周期切换 */}
        <SegRow options={MK_OPTIONS} value={mk} onChange={setMk} />
        <SegRow options={PERIOD_OPTIONS} value={period} onChange={setPeriod} style={{ paddingTop: 8 }} />

        {/* 大盘主力净流入 */}
        <View style={[st.card, st.cardFp, { backgroundColor: colors.card, boxShadow: cardShadowCss(colors.isDark) }]}>
          <View style={st.headRow}>
            <Text style={{ color: '#677085', fontSize: 12.5 * fontScale }}>
              { flow?.name ?? '--' }大盘主力净流入{flow?.cur ? `（${flow.cur}）` : ''}
            </Text>
            <View style={[st.periodTag, { backgroundColor: colors.tint }]}>
              <Text style={{ color: colors.ac, fontSize: 11 * fontScale }}>{period}</Text>
            </View>
          </View>

          <Text
            style={[
              st.netAmount,
              { color: netColor, fontSize: 30 * fontScale, fontVariant: ['tabular-nums'], letterSpacing: 0.2 },
            ]}
          >
            {!flow || !hasPeriod ? '--' : `${net >= 0 ? '+' : ''}${net.toFixed(2)}`}
          </Text>

          <View style={st.ioRow}>
            {[
              { label: '主力流入', value: flow?.inflow ?? 0, color: up },
              { label: '主力流出', value: flow?.outflow ?? 0, color: down },
              { label: mk === 'CN' ? '北向资金' : mk === 'HK' ? '南向资金' : 'ETF资金净流入', value: flow?.northbound ?? 0, color: (flow?.northbound ?? 0) >= 0 ? up : down },
              {
                label: mk === 'CN' ? '融资余额变动' : mk === 'HK' ? '卖空成交额' : '期权看涨/看跌比',
                value: flow?.marginChange ?? 0,
                color: (flow?.marginChange ?? 0) >= 0 ? up : down,
                /**
                 * 原型 `20261102.html` L2110：
                 *   `${MF.m==='US'?`<b>${ext[1].toFixed(2)}</b>`:cl(ext[1],sgn(ext[1]))}`
                 * ⇒ **美股的「期权看涨/看跌比」是中性比率值**：
                 *    不带正负号、不着涨跌色（用 `--ink` 主文字色）。
                 *    A股/港股的「融资余额变动 / 卖空成交额」才带符号与涨跌色。
                 */
                neutral: mk === 'US',
              },
            ].map((it) => (
              <View key={it.label} style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ color: '#98A1B2', fontSize: 10.5 * fontScale }}>
                  {it.label}
                </Text>
                <Text
                  style={{
                    color: it.neutral ? colors.ink : it.color,
                    fontSize: 13 * fontScale,
                    fontWeight: '600',
                    marginTop: 2,
                    fontVariant: ['tabular-nums'], letterSpacing: 0.2,
                  }}
                >
                  {!flow || !hasPeriod
                    ? '--'
                    : it.neutral
                      ? it.value.toFixed(2)
                      : `${it.value >= 0 ? '+' : ''}${it.value.toFixed(2)}`}
                </Text>
              </View>
            ))}
          </View>

          {/* 累计走势 */}
          {hasTrend ? (
            <Svg width="100%" height={96} viewBox="0 0 320 96" preserveAspectRatio="none">
              <Defs>
                <LinearGradient id="mfg" x1="0" x2="0" y1="0" y2="1">
                  <Stop offset="0" stopColor={netColor} stopOpacity={0.22} />
                  <Stop offset="1" stopColor={netColor} stopOpacity={0} />
                </LinearGradient>
              </Defs>
              <Line
                x1="0"
                x2={320}
                y1={48}
                y2={48}
                stroke="rgba(120,135,165,0.35)"
                strokeDasharray="3 3"
              />
            </Svg>
          ) : (
            /**
             * ⚠️ **2026-11-12：不再画「随机正弦曲线」**
             * 后端暂无日内累计序列 ⇒ 诚实提示，不画编造的曲线。
             */
            <View style={st.noTrend}>
              <Text style={{ color: '#98A1B2', fontSize: 11.5 * fontScale, textAlign: 'center' }}>
                暂无资金累计走势数据（后端未提供日内序列）
              </Text>
            </View>
          )}
          <View style={st.axisRow}>
            <Text style={{ color: '#A3ABBA', fontSize: 10 * fontScale }}>09:30</Text>
            <Text style={{ color: '#A3ABBA', fontSize: 10 * fontScale }}>
              {period === '今日' ? '资金累计走势' : `${period}累计走势`}
            </Text>
            <Text style={{ color: '#A3ABBA', fontSize: 10 * fontScale }}>
              {mk === 'CN' ? '15:00' : '16:00'}
            </Text>
          </View>
        </View>

        {/* 大盘指数 —— 原型 `.mfi > div { padding:10px 8px; border-radius:10px; background:var(--tint) }` */}
        <View style={[st.card, st.cardFp, { backgroundColor: colors.card, boxShadow: cardShadowCss(colors.isDark) }]}>
          {/* 原型 `.fsh{ margin-bottom:8px }`（20261102.html L648）—— 用默认 8px，不要覆盖成 10 */}
          <FieldLabel>大盘指数</FieldLabel>
          <View style={st.idxRow}>
            {indexFlowList.map((it) => {
              const q = ALL_QUOTES[it.code];
              if (!q) return null;
              /**
               * ⚠️ **2026-11-13** —— 涨跌幅优先用**后端 `change`**。
               *   （后端 `prev` 对 CN/HK 不可信，自算会恒为 0）
               */
              const { change, pct } = calcChange(q.p, q.prev, q.change);
              const dir = direction(change);
              const c = dir === 'up' ? up : dir === 'down' ? down : colors.t3;
              return (
                <ScalePressable
                  key={it.code}
                  onPress={() => navigation.navigate('Detail', { code: it.code })}
                  scale={0.98}
                  duration={120}
                  translateY={1}
                  style={[st.idxItem, { backgroundColor: colors.tint }]}
                >
                  <Text
                    numberOfLines={1}
                    style={{ color: colors.t1, fontSize: 12.5 * fontScale, fontWeight: '600' }}
                  >
                    {q.name}
                  </Text>
                  <View style={st.idxQuote}>
                    <Text style={{ color: c, fontSize: 11 * fontScale, fontVariant: ['tabular-nums'], letterSpacing: 0.2 }}>
                      {fxOrDash(q.p, q.d)}
                    </Text>
                    <Text style={{ color: c, fontSize: 11 * fontScale, fontVariant: ['tabular-nums'], letterSpacing: 0.2 }}>
                      {fmtPercent(pct)}
                    </Text>
                  </View>
                  <Text style={{ color: '#98A1B2', fontSize: 10.5 * fontScale }}>
                    主力{' '}
                    <Text style={{ color: it.main >= 0 ? up : down, fontWeight: '600' }}>
                      {it.main >= 0 ? '+' : ''}
                      {(it.main * factor).toFixed(2)}
                    </Text>
                  </Text>
                </ScalePressable>
              );
            })}
          </View>
        </View>

        {/* 资金分布 —— 原型 `.fcard.fp > .fsh`（标题与条目有间距） */}
        <View style={[st.card, st.cardFp, { backgroundColor: colors.card, boxShadow: cardShadowCss(colors.isDark) }]}>
          <FieldLabel>资金分布{flow?.cur ? `（${flow.cur}）` : ''}</FieldLabel>
          {(flow?.distribution ?? []).map((d) => (
            <HBar
              key={d.label}
              label={d.label}
              value={`${d.value >= 0 ? '+' : ''}${(d.value * factor).toFixed(2)}`}
              ratio={(Math.abs(d.value) / distMax) * 100}
              color={d.value >= 0 ? up : down}
            />
          ))}
          {(flow?.distribution ?? []).length === 0 ? (
            <Text style={{ color: '#98A1B2', fontSize: 12 * fontScale, paddingVertical: 12 }}>
              暂无资金分布数据
            </Text>
          ) : null}
        </View>

        {/* 行业板块主力净流入 —— 原型 `.fcard.fp > .fsh` */}
        <View style={[st.card, st.cardFp, { backgroundColor: colors.card, boxShadow: cardShadowCss(colors.isDark) }]}>
          <FieldLabel>行业板块主力净流入{flow?.cur ? `（${flow.cur}）` : ''}</FieldLabel>
          {(flow?.sectors ?? []).map((s) => (
            <HBar
              key={s.name}
              label={s.name}
              value={`${s.value >= 0 ? '+' : ''}${(s.value * factor).toFixed(2)}`}
              ratio={(Math.abs(s.value) / sectorMax) * 100}
              color={s.value >= 0 ? up : down}
            />
          ))}
          {(flow?.sectors ?? []).length === 0 ? (
            <Text style={{ color: '#98A1B2', fontSize: 12 * fontScale, paddingVertical: 12 }}>
              暂无行业板块资金数据
            </Text>
          ) : null}
        </View>

        {/* 个股主力净流入 */}
        <View style={[st.card, { backgroundColor: colors.card, paddingVertical: 14, boxShadow: cardShadowCss(colors.isDark) }]}>
          <View style={{ paddingHorizontal: 14 }}>
            <FieldLabel style={{ marginBottom: 10 }}>
              {flow?.name ?? '--'}个股主力净流入
            </FieldLabel>
          </View>
          <View style={st.tblHead}>
            {[
              { t: '股票', flex: 1.6 },
              { t: '最新价', flex: 1, align: 'right' as const },
              { t: '涨跌幅', flex: 1, align: 'right' as const },
              { t: '主力净流入', flex: 1.1, align: 'right' as const },
            ].map((c) => (
              <Text
                key={c.t}
                style={{
                  flex: c.flex,
                  color: '#98A1B2',
                  fontSize: 11 * fontScale,
                  textAlign: c.align ?? 'left',
                }}
              >
                {c.t}
              </Text>
            ))}
          </View>
          {stockFlowList.map((it) => {
            const q = ALL_QUOTES[it.code];
            if (!q) return null;
            /**
             * ⚠️ **2026-11-13** —— 涨跌幅优先用**后端 `change`**。
             *   （后端 `prev` 对 CN/HK 不可信，自算会恒为 0）
             */
            const { change, pct } = calcChange(q.p, q.prev, q.change);
            const dir = direction(change);
            const c = dir === 'up' ? up : dir === 'down' ? down : colors.t3;
            const main = it.main * factor;
            return (
              <ScalePressable
                key={it.code}
                onPress={() => navigation.navigate('Detail', { code: it.code })}
                scale={0.98}
                duration={120}
                translateY={1}
                style={[st.tblRow, { borderTopColor: colors.rowLine }]}
              >
                <View style={{ flex: 1.6 }}>
                  <Text
                    numberOfLines={1}
                    style={{ color: colors.t1, fontSize: 12.5 * fontScale, fontWeight: '400' }}
                  >
                    {q.name}
                  </Text>
                  <Text style={{ color: '#98A1B2', fontSize: 10.5 * fontScale, marginTop: 2 }}>
                    {q.code}
                  </Text>
                </View>
                <Text
                  style={{
                    flex: 1,
                    color: colors.t1,
                    textAlign: 'right',
                    fontSize: 12.5 * fontScale,
                    fontVariant: ['tabular-nums'], letterSpacing: 0.2,
                  }}
                >
                  {fxOrDash(q.p, q.d)}
                </Text>
                <Text
                  style={{
                    flex: 1,
                    color: c,
                    textAlign: 'right',
                    fontSize: 12.5 * fontScale,
                    fontVariant: ['tabular-nums'], letterSpacing: 0.2,
                  }}
                >
                  {fmtPercent(pct)}
                </Text>
                <Text
                  style={{
                    flex: 1.1,
                    color: main >= 0 ? up : down,
                    textAlign: 'right',
                    fontSize: 12.5 * fontScale,
                    fontWeight: '600',
                    fontVariant: ['tabular-nums'], letterSpacing: 0.2,
                  }}
                >
                  {main >= 0 ? '+' : ''}
                  {main.toFixed(2)}亿
                </Text>
              </ScalePressable>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
  filterWrap: { paddingHorizontal: 12, paddingTop: 12 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  /** 原型 `.fcard { margin:10px 12px 0; background:#fff; border-radius:14px; overflow:hidden }` */
  card: {
    marginHorizontal: 12,
    marginTop: 10,
    borderRadius: 14,
  },
  /** 原型 `.fp { padding:14px }` */
  cardFp: { padding: 14 },
  /** 原型 `.mfh-t { display:flex; justify-content:space-between; align-items:center; font-size:12.5px; color:#677085 }` */
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  /** 原型 `.mfh-t small { font-size:11px; padding:1px 8px; border-radius:9px; background:var(--tint); color:var(--ac) }` */
  periodTag: { paddingHorizontal: 8, paddingVertical: 1, borderRadius: 9 },
  /** 原型 `.mfh-v { font-size:30px; font-weight:700; margin:6px 0 10px; letter-spacing:.3px }` */
  netAmount: { fontWeight: '700', marginTop: 6, marginBottom: 10, letterSpacing: 0.3 },
  /** 原型 `.mfh-io { display:grid; grid-template-columns:repeat(4,1fr); gap:6px; font-size:13px }` */
  ioRow: { flexDirection: 'row', gap: 6 },
  /** 原型 `.mfh-ax { display:flex; justify-content:space-between; font-size:10px; color:#A3ABBA; margin-top:4px }` */
  axisRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  /** ⚠️ 2026-11-12：后端无日内序列时的诚实提示容器 */
  noTrend: {
    height: 96,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** 原型 `.mfi { display:grid; grid-template-columns:repeat(3,1fr); gap:8px }` */
  idxRow: { flexDirection: 'row', gap: 8 },
  /** 原型 `.mfi>div { padding:10px 8px; border-radius:10px; background:var(--tint); display:flex; flex-direction:column; gap:3px }` */
  idxItem: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 10,
    gap: 3,
  },
  /** 原型 `.mfi span { font-size:11px; display:flex; justify-content:space-between }` */
  idxQuote: { flexDirection: 'row', justifyContent: 'space-between' },
  /** 原型 `.tbl .tr { display:grid; grid-template-columns:var(--cols); align-items:center; gap:6px; padding:10px 14px; font-size:12.5px; border-top:1px solid rgba(120,135,165,.1) }` */
  tblHead: { flexDirection: 'row', gap: 6, paddingVertical: 9, paddingHorizontal: 14 },
  tblRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderTopWidth: 1,
  },
});
