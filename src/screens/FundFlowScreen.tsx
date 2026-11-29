/**
 * 资金流向 —— 对应原型 `组件/功能页/59_资金流向.html`
 *
 * 市场切换（A股 / 港股 / 美股）→ 周期切换（今日 / 5日 / 20日）
 * 内容：大盘主力净流入 + 累计走势 + 大盘指数 + 资金分布 + 行业板块 + 个股排行
 */
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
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
type Rt = RouteProp<RootStackParamList, 'FundFlow'>;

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
 * ⚠️ **2026-11-16：后端 `period` 参数已生效**（此前判断有误）。
 *
 * 之前这里写死 `PERIOD_SUPPORTED = '今日'`，理由是「后端只提供当日汇总」。
 * **实测（2026-11-16）推翻了这个结论**：
 *
 * ```
 * GET /market/fund-flow?market=CN&period=1d
 *   → { period:"day", days:1, trend:[{date:"2026-11-13", net:-600.2138}] }
 * GET /market/fund-flow?market=CN&period=5d
 *   → { period:"5d",  days:5, trend:[{date:"2026-11-09",net:128.569}, … 5 条] }
 * ```
 *
 * ⇒ **后端支持 `period=5d`，并返回真实 5 日「每日主力净额」序列** ⇒
 *    「5日」页签可以显示**真数据**（而不是 `--`）。
 *
 * ⚠️ **`20d` 不支持** —— 实测穷举了 16 个 token（`20d` / `10d` / `1w` / `1m` /
 *    `d20` / `month20` …），**只有 `5d`（大小写均可）被识别**，其余全部回落到
 *    `day` / 1 天 ⇒ 「20日」仍显示 `--`（诚实空状态）。
 */
const PERIOD_TO_API: Record<Period, string | undefined> = {
  今日: '1d',
  '5日': '5d',
  '20日': undefined,
};

/** 当前周期后端是否有真实数据（`undefined` ⇒ 后端不支持该周期） */
function periodSupported(p: Period): boolean {
  return PERIOD_TO_API[p] !== undefined;
}

/**
 * ⚠️ **2026-11-12：已移除 `buildTrend()` 随机正弦曲线**
 *
 * 之前用 `Math.sin()` 合成「资金累计走势」曲线 ⇒ 完全是编造的数据。
 * ⇒ 现在显示**后端真实的 `trend[]`**（`period=5d` 时为 5 日每日主力净额）。
 */

export function FundFlowScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Rt>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, up, down } = useTheme();

  const [mk, setMk] = useState<MarketKey>(route.params?.market ?? 'CN');
  const [period, setPeriod] = useState<Period>('今日');

  /** 从美股/港股 Tab 进来时自动落在对应市场；同一页面内再次进入时同步切换 */
  useEffect(() => {
    if (route.params?.market && route.params.market !== mk) setMk(route.params.market);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.params?.market]);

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
    /**
     * ⚠️ **2026-11-16** —— 按当前周期传 `period`（`今日`→`1d` / `5日`→`5d`）。
     *
     * 后端 `period=5d` 会返回**真实的 5 日每日主力净额**（`trend[]` 5 条）。
     *
     * ⚠️⚠️ **2026-11-29** —— **这个页面必须要大盘口径**（它就是大盘资金流页）
     * ⇒ 超时给 **60 秒**（默认 15 秒必然不够）。
     *
     * ⚠️ 后端已加 Redis 缓存（TTL 300 秒）⇒ 第二次进来**秒开**。
     */
    api.market.fetchFundFlow(mk, PERIOD_TO_API[period], undefined, 60000).then(
      (r) => {
        if (alive) setRemoteFlow(r);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [mk, period]);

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
   * ⚠️ **2026-11-16** —— 后端 `period` 已生效 ⇒ **不再做「倍数放大」**，
   * 而是**按周期真实取数**（`今日`→`1d`，`5日`→`5d`）。
   *
   * ⇒ `factor` 恒为 1（后端返回的已经是该周期的真实值）。
   */
  const factor = 1;
  /** 当前周期后端是否有数据（`20日` 后端不支持 ⇒ `--`） */
  const hasPeriod = periodSupported(period);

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
   * ⭐ **近 N 日主力净额序列 —— 后端真实 `trend[]`**（2026-11-16）。
   *
   * ## 为什么现在有了
   *
   * 之前这里 `const hasTrend = false;`（判定「后端不提供日内累计序列」）
   * ⇒ 页面只显示一行提示文字。
   *
   * **实测（2026-11-16）**：后端 `period=5d` 会返回**真实的 5 日每日主力净额**：
   *
   * ```json
   * { "period": "5d", "days": 5,
   *   "trend": [ { "date": "2026-11-09", "net": 128.569 },
   *              { "date": "2026-11-10", "net": 172.672 },
   *              { "date": "2026-11-11", "net": 198.4733 },
   *              { "date": "2026-11-12", "net": -524.113 },
   *              { "date": "2026-11-13", "net": -600.2138 } ] }
   * ```
   *
   * ⇒ 现在画**真实的柱状图**（正负上下分列，中轴线分隔），单位与 `cur` 一致。
   *
   * ⚠️ **「今日」周期只有 1 个点** ⇒ 单点柱状图没有意义 ⇒ 只在 ≥ 2 点时展示。
   */
  const trend = useMemo(
    () => (remoteFlow?.trend ?? []).filter((t) => Number.isFinite(t?.net)),
    [remoteFlow],
  );
  const hasTrend = trend.length >= 2;
  /** 柱状图的最大绝对值（相对中轴，柱高上限 50%） */
  const trendMax = useMemo(
    () => trend.reduce((m, t) => Math.max(m, Math.abs(t.net)), 0) || 1,
    [trend],
  );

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
        removeClippedSubviews={Platform.OS === 'android'}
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

          {/* ⭐ 近 N 日主力净额 —— 后端真实 `trend[]`（2026-11-16） */}
          {hasTrend ? (
            <View style={st.trendBars}>
              {trend.map((t) => {
                const v = t.net;
                const pos = v >= 0;
                /** 相对中轴，柱高上限 50% */
                const h = (Math.abs(v) / trendMax) * 50;
                const c = pos ? up : down;
                /** `2026-11-13` ⇒ `11/13` */
                const md = t.date ? t.date.slice(5).replace('-', '/') : '--';
                return (
                  <View key={t.date} style={st.trendCol}>
                    <Text style={[st.trendNum, { color: c, fontSize: 10 * fontScale }]}>
                      {`${v >= 0 ? '+' : ''}${v.toFixed(1)}`}
                    </Text>
                    <View style={st.trendTrack}>
                      <View style={st.trendAxis} />
                      {h > 0.4 ? (
                        <View
                          style={[
                            st.trendFill,
                            pos ? { bottom: '50%' } : { top: '50%' },
                            { height: `${h}%`, backgroundColor: c },
                          ]}
                        />
                      ) : null}
                    </View>
                    <Text style={[st.trendDate, { fontSize: 9.5 * fontScale }]}>{md}</Text>
                  </View>
                );
              })}
            </View>
          ) : (
            /**
             * ⚠️ **诚实提示** —— 后端当前周期没有 ≥2 个数据点
             * （`今日` 只有 1 天；`20日` 后端尚未支持）。
             */
            <View style={st.noTrend}>
              <Text style={{ color: '#98A1B2', fontSize: 11.5 * fontScale, textAlign: 'center' }}>
                {hasPeriod
                  ? '暂无多日资金序列数据'
                  : '暂无该周期的资金序列数据'}
              </Text>
            </View>
          )}
          <View style={st.axisRow}>
            <Text style={{ color: '#A3ABBA', fontSize: 10 * fontScale }}>
              {hasTrend ? trend[0]?.date?.slice(5).replace('-', '/') ?? '' : '—'}
            </Text>
            <Text style={{ color: '#A3ABBA', fontSize: 10 * fontScale }}>
              {period === '今日' ? '资金累计走势' : `近 ${period}主力净额`}
            </Text>
            <Text style={{ color: '#A3ABBA', fontSize: 10 * fontScale }}>
              {hasTrend
                ? trend[trend.length - 1]?.date?.slice(5).replace('-', '/') ?? ''
                : '—'}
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
  /** ⭐ 2026-11-16：近 N 日主力净额柱状图（对齐 `StockFundFlow` 的 `.sf-bars`） */
  trendBars: { flexDirection: 'row', gap: 6, height: 120, marginTop: 4 },
  trendCol: { flex: 1, alignItems: 'center' },
  trendNum: { height: 14, fontWeight: '600' },
  trendTrack: { flex: 1, width: 14, position: 'relative' },
  trendAxis: {
    position: 'absolute',
    left: -8,
    right: -8,
    top: '50%',
    height: 1,
    backgroundColor: 'rgba(120,135,165,0.2)',
  },
  trendFill: { position: 'absolute', left: 0, width: 14, borderRadius: 3 },
  trendDate: { color: '#A3ABBA', marginTop: 4 },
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
