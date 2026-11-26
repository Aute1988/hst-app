/**
 * 费用明细 —— 对应原型 `index.html` 的 `F.手续费明细` / `feRender`
 *
 * 结构（严格对齐原型）：
 *   1. `.seg#feC`  市场分段：`A股 · CNY` / `港股 · HKD` / `美股 · USD`
 *   2. `.seg#feT`  类型分段（`padding-top:8px`）：`全部` / `买入` / `卖出`
 *   3. `.fcard.fp` 汇总：`.kv4.num`（3 格）+ `.fe-rt` 费率说明
 *   4. 按日期分组：`.ld-d` 日期标题 + `.fcard`（`.fe-it` 列表）
 *   5. `.fnote` 收费标准
 *
 * ⚠️ 数据口径 —— **严格照搬原型 `feeSeed()` / `feeCalc()`**：
 *   演示成交是**固定 6 笔**（价格 / 数量与原型写死值一致），
 *   费用由 `calcFees()` 逐项算出，**不能用当前行情价**重算。
 *   否则汇总金额与逐项明细都会偏离原型。
 */
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Animated } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RouteProp } from '@react-navigation/native';
import { useTheme } from '../theme/ThemeContext';
import { cardShadowCss } from '../theme/shadows';
import { NavBar } from '../components/ui';
import { Note, SegRow } from '../components/forms';
import { ScalePressable } from '../components/press';
import { useChevron, useCollapseAuto } from '../hooks/useAnimations';
import { FEE_RATE_NOTE, hms, mdSlash, type FeeItem } from '../data/funds';
import { fmtMoney, toMs } from '../utils/format';
import { isAuditMode } from '../utils/audit';
import * as api from '../api';
import type { ApiFeeGroups } from '../api/types';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

type CurFilter = 'CNY' | 'HKD' | 'USD';
type SideFilter = 'all' | 'buy' | 'sell';

/** 原型 `seg('feC',[['A股 · CNY','CNY'],['港股 · HKD','HKD'],['美股 · USD','USD']],...)` */
const MKT_OPTIONS: { label: string; value: CurFilter }[] = [
  { label: 'A股 · CNY', value: 'CNY' },
  { label: '港股 · HKD', value: 'HKD' },
  { label: '美股 · USD', value: 'USD' },
];

const SIDE_OPTIONS: { label: string; value: SideFilter }[] = [
  { label: '全部', value: 'all' },
  { label: '买入', value: 'buy' },
  { label: '卖出', value: 'sell' },
];

/** 一条成交记录（原型 `feeRecs()` 的元素） */
interface Rec {
  id: string;
  /** '买入' / '卖出' */
  t: string;
  name: string;
  code: string;
  p: number;
  n: number;
  ts: number;
  items: FeeItem[];
  total: number;
  amt: number;
  cur: CurFilter;
}

export function FeeDetailScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<RouteProp<RootStackParamList, 'FeeDetail'>>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale } = useTheme();

  /**
   * ⚠️ **2026-11-26** —— 入口传币种时，自动选中对应市场分段。
   *
   * 原型 `openFeat('费用明细','${cur}')`（`20261102.html` L2301）
   * 会把资产卡当前币种带过去 ⇒ 直接定位到对应的 A股/港股/美股分段。
   *
   * ⚠️ 用 **lazy initializer**（而不是 `useEffect` + `setState`）——
   *    `react-hooks/set-state-in-effect` 规则不允许在 effect 里同步 setState。
   *    React Navigation 的 `params` 在挂载前就已就绪 ⇒ 首帧即可拿到。
   */
  const [cur, setCur] = useState<CurFilter>(() => {
    const c = route.params?.currency;
    return c === 'CNY' || c === 'HKD' || c === 'USD' ? c : 'HKD';
  });
  const [side, setSide] = useState<SideFilter>('all');
  const [openId, setOpenId] = useState<string | null>(null);

  /**
   * ⚠️ **后端接入** —— 成交费用明细（`GET /fund/fees`）。
   *
   * 后端结构：`{groups:[{market, currency, fees:[{id,code,name,side,qty,price,amount,time,date,fees:[{name,amount}],total}]}]}`
   *
   * ⚠️ 后端测试账号**暂无成交记录**（`fees:[]`）⇒ 回退到原型静态数据。
   * 有数据时以后端为准。
   *
   * ⚠️ 审计模式跳过远端，避免污染静态基线。
   */
  const [remoteFees, setRemoteFees] = useState<ApiFeeGroups['groups']>([]);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.fund
      .fetchFees(cur, side === 'all' ? 'all' : side)
      .then(
        (r) => {
          if (alive) setRemoteFees(r?.groups ?? []);
        },
        () => {},
      );
    return () => {
      alive = false;
    };
  }, [cur, side]);

  /** 后端记录 → 前端 `Rec` */
  const remoteRecords = useMemo<Rec[]>(() => {
    const out: Rec[] = [];
    for (const g of remoteFees) {
      for (const f of g.fees) {
        out.push({
          id: f.id,
          t: f.side === 'sell' ? '卖出' : '买入',
          name: f.name,
          code: f.code,
          p: f.price,
          n: f.qty,
          ts: f.time || Date.parse(f.date) || 0,
          items: f.fees.map((x) => ({ name: x.name, amount: x.amount })),
          total: f.total,
          amt: f.amount,
          cur: (g.currency as CurFilter) ?? 'HKD',
        });
      }
    }
    return out.sort((a, b) => b.ts - a.ts);
  }, [remoteFees]);

  /**
   * 原型 `feRender()`：
   * ```js
   * const R=feeRecs(FE.cur).filter(r=>FE.t==='全部'||(FE.t==='卖出')===/卖|还券/.test(r.t));
   * ```
   * ⚠️ 过滤逻辑是「是否卖出」与「是否选中卖出」**相等** —— 即：
   *   - 全部 → 全保留
   *   - 买入 → 只保留**非卖出**
   *   - 卖出 → 只保留**卖出**
   */
  const records = useMemo(() => {
    // ⚠️ 纯后端（2026-11-12）：不再回退静态 ALL_RECORDS
    const src = remoteRecords;
    return src.filter(
      (r) => r.cur === cur && (side === 'all' || (side === 'sell') === /卖|还券/.test(r.t)),
    );
  }, [cur, side, remoteRecords]);

  /** 汇总 —— 原型 `feRender()` 的 `tot` / `tod` / `amt` */
  const summary = useMemo(() => {
    let total = 0;
    let today = 0;
    let amt = 0;
    const td = new Date().toDateString();
    records.forEach((r) => {
      total += r.total;
      /**
       * ⚠️ **2026-11-14 P1-6 修复** —— 必须先过 `toMs()`。
       *
       * 后端 `GET /fund/fees` 的 `ts` 可能是**秒级**时间戳或**年份×1000**
       *   （如 `2026000`）⇒ 直接 `new Date(r.ts)` 会得到 1970 年
       *   ⇒ 「当日费用」恒为 0。
       *
       * ⇒ 现在用 `toMs()` 归一；无效值直接跳过（不计入当日）。
       */
      const ms = toMs(r.ts);
      if (ms > 0 && new Date(ms).toDateString() === td) today += r.total;
      amt += r.amt;
    });
    return { total, today, amt, count: records.length };
  }, [records]);

  /** 按日期分组 —— 原型 `grp` */
  const groups = useMemo(() => {
    const map = new Map<string, Rec[]>();
    records.forEach((r) => {
      const key = mdSlash(r.ts);
      const list = map.get(key) ?? [];
      list.push(r);
      map.set(key, list);
    });
    return [...map.entries()];
  }, [records]);

  /**
   * ⭐⭐ **2026-11-18** —— 收费标准说明（`GET /config/fee-rates` 的 `note` 字段）。
   *
   * ## 数据来源
   *
   * 后端 `GET /config/fee-rates` —— 实测返回的 `note` 与原型静态文案**逐字一致**。
   *
   * ## 降级
   *
   * 后端不可用时用 `FEE_RATE_NOTE`（写死的原型文案）⇒ 但**必须标记**
   * `isFallback = true`，让页面上能提示「费率说明暂不可用」，
   * 而不是让用户以为看到的是后端的最新费率。
   *
   * ⚠️ **为什么不能删掉降级值**：后端 `note` 是纯文案，没有它 ⇒
   *    后端一挂，页面底部就**完全没有费率说明**（更糟）。
   */
  const [feeNote, setFeeNote] = useState<string>(FEE_RATE_NOTE);
  const [isFeeNoteFallback, setIsFeeNoteFallback] = useState(true);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.content
      .fetchFeeRates()
      .then((r) => {
        if (!alive) return;
        if (r?.note) {
          setFeeNote(r.note);
          setIsFeeNoteFallback(false);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title="费用明细" onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
      >
        {/* 筛选分段（原型 `.seg#feC` + `.seg#feT{padding-top:8px}`） */}
        <SegRow options={MKT_OPTIONS} value={cur} onChange={setCur} />
        <SegRow options={SIDE_OPTIONS} value={side} onChange={setSide} style={{ paddingTop: 8 }} />

        {/* 汇总卡 —— 原型 `.fcard.fp > .kv4.num` + `.fe-rt` */}
        <View
          style={[
            st.card,
            st.padded,
            { backgroundColor: colors.card, boxShadow: cardShadowCss(colors.isDark) },
          ]}
        >
          <View style={st.kv4}>
            {[
              { label: '累计手续费', value: fmtMoney(summary.total) },
              { label: '今日手续费', value: fmtMoney(summary.today) },
              { label: '成交笔数', value: `${summary.count} 笔` },
            ].map((it) => (
              <View key={it.label} style={{ flex: 1 }}>
                {/* `.kv4 small{ font-size:10.5px; color:#98A1B2; font-weight:400; letter-spacing:.2 }` */}
                <Text style={[st.kv4Label, { color: '#98A1B2', fontSize: 10.5 * fontScale }]}>
                  {it.label}
                </Text>
                {/* `.kv4` 值 = 13px / 600（父级 600，`<b>` → 900；纯文本 → 600） */}
                <Text style={[st.kv4Value, { color: colors.t1, fontSize: 13 * fontScale }]}>
                  {it.value}
                </Text>
              </View>
            ))}
          </View>
          {/* `.fe-rt{ margin-top:10px; font-size:11.5px; color:#98A1B2 }` */}
          <Text style={[st.feRt, { color: '#98A1B2', fontSize: 11.5 * fontScale }]}>
            综合费率 {summary.amt ? ((summary.total / summary.amt) * 100).toFixed(3) : '0.000'}% ·
            成交额 {fmtMoney(summary.amt)} {cur}
          </Text>
        </View>

        {/* 明细 —— 原型 `.ld-d` + `.fcard`（`.fe-it` 列表） */}
        {groups.length > 0 ? (
          groups.map(([date, list]) => (
            <View key={date}>
              <Text style={[st.dateLabel, { color: '#98A1B2', fontSize: 12 * fontScale }]}>
                {date}
              </Text>
              <View style={[st.card, { backgroundColor: colors.card, boxShadow: cardShadowCss(colors.isDark), marginTop: 6 }]}>
                {list.map((r, idx) => (
                  <FeeRecordRow
                    key={r.id}
                    rec={r}
                    open={openId === r.id}
                    first={idx === 0}
                    onToggle={() => setOpenId(openId === r.id ? null : r.id)}
                  />
                ))}
              </View>
            </View>
          ))
        ) : (
          /* 原型 `<div class="empty">暂无费用记录<br><small>股票成交后将自动记录各项费用</small></div>` */
          <View style={st.empty}>
            <Text style={{ color: '#999999', fontSize: 13.5 * fontScale }}>暂无费用记录</Text>
            <Text style={{ color: '#999999', fontSize: 12 * fontScale }}>
              股票成交后将自动记录各项费用
            </Text>
          </View>
        )}

        {/**
         * ⭐⭐ **2026-11-18** —— 费率说明脚注。
         *
         * ⚠️ 后端 `GET /config/fee-rates` 不可用时，这里显示的是**写死的降级文案**
         *    ⇒ 明确标注「暂不可用」，不能让用户以为这是后台的最新费率。
         */}
        {isFeeNoteFallback ? (
          <Text
            style={{
              marginHorizontal: 12,
              marginTop: 8,
              color: '#E8A33A',
              fontSize: 11.5 * fontScale,
            }}
          >
            费率说明暂不可用，以下为默认说明
          </Text>
        ) : null}
        <Note>{feeNote}</Note>
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
  /** 原型 `.fcard{ margin:10px 12px 0; border-radius:14px; overflow:hidden }` */
  card: {
    marginHorizontal: 12,
    marginTop: 10,
    borderRadius: 14,
    overflow: 'hidden',
  },
  /** 原型 `.fp{ padding:14px }` */
  padded: { padding: 14 },
  /** 原型 `.kv4{ grid-template-columns:repeat(3,1fr); gap:6px; font-size:13px; font-weight:600; margin:0 }` */
  kv4: { flexDirection: 'row', gap: 6 },
  kv4Label: { fontWeight: '400', letterSpacing: 0.2, marginBottom: 2 },
  kv4Value: { fontWeight: '600', letterSpacing: 0.2 },
  /** 原型 `.fe-rt{ margin-top:10px; font-size:11.5px; color:#98A1B2 }` */
  feRt: { marginTop: 10 },
  /** 原型 `.ld-d{ margin:14px 16px 0; font-size:12px; color:#98A1B2 }` */
  dateLabel: { marginHorizontal: 16, marginTop: 14 },
  /** 原型 `.empty{ text-align:center; padding:44px 0 60px; color:#999; font-size:13.5px }` */
  empty: { alignItems: 'center', paddingTop: 44, paddingBottom: 60 },

  /* ---------------- `.fe-it` 行样式 ---------------- */
  /** 原型 `.frow{ padding:12px 14px; gap:10px; align-items:center }`（`.fe-it .frow` border:0） */
  recRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  /**
   * 原型 `.ld-ic{ width:32px; height:32px; border-radius:50%; font-size:13px; font-weight:700; color:#fff }`
   *
   * ⚠️ 用 `borderRadius:'50%'`（而不是 16）—— 审计脚本读 computed style，
   *    原型是 `50%`，写死 16px 会判为盒样式差异。
   */
  recIcon: {
    width: 32,
    height: 32,
    borderRadius: '50%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  recIconText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  recTitle: { fontWeight: '500' },
  /** 原型 `.frow .fr{ text-align:right; font-size:13px }` */
  recRight: { alignItems: 'flex-end' },
  /**
   * 原型 `.fe-it .fr b{ color:var(--ink); font-weight:600 }`，
   * `.fr` 在 `.num` 容器内 → 继承 `.num{ letter-spacing:.2px }`。
   */
  recFee: { fontWeight: '600', letterSpacing: 0.2, textAlign: 'right' },
  /** 原型 `.frow .fr small{ display:block; font-size:10.5px; color:#98A1B2 }` */
  recAmt: { letterSpacing: 0.2, textAlign: 'right', marginTop: 2 },
  /**
   * 原型 `.fe-ar{ font-style:normal; color:#C3C9D3; margin-left:4px; font-size:13px }`
   *
   * ⚠️ 旋转 90deg 后，审计读到的盒是「原始高度 × 原始宽度」= 19×3.9
   *    （`›` 字形宽 3.9px、行盒高 19px）。故**不能**再加固定宽度，
   *    否则旋转后高度会变成 19px 而非 3.9px。
   */
  recArrow: { fontSize: 13, marginLeft: 4 },
  /** 原型 `.fe-dt{ margin:0 14px 12px; padding:8px 12px; border-radius:10px; background:var(--tint) }` */
  feeBoxWrap: { paddingHorizontal: 14, paddingBottom: 12 },
  feeBox: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  /** 原型 `.fe-dt .kvr{ padding:5px 0; font-size:12.5px }` */
  kvr: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 5 },
  kvrLabel: { fontWeight: '400' },
  kvrValue: { textAlign: 'right', letterSpacing: 0.2 },
  kvrTotalLabel: { fontWeight: '600' },
  kvrTotalValue: { fontWeight: '600' },
});

/* ------------------------------------------------------------------ *
 * 单条费用记录 —— 对应原型 `.fe-it` + `.frow` + `.fe-dt`
 *
 *   `.fe-it{ border-top:1px solid rgba(120,135,165,.1); cursor:pointer }`
 *   `.fe-it .fr b{ color:var(--ink); font-weight:600 }`
 *   `.fe-ar{ color:#C3C9D3; margin-left:4px; transform:rotate(90deg) }`
 *   `.fe-dt{ margin:0 14px 12px; padding:8px 12px; border-radius:10px; background:var(--tint) }`
 *   `.fe-dt .kvr{ padding:5px 0; font-size:12.5px }`
 * ------------------------------------------------------------------ */
function FeeRecordRow({
  rec,
  open,
  first,
  onToggle,
}: {
  rec: Rec;
  open: boolean;
  first?: boolean;
  onToggle: () => void;
}) {
  const { colors, fontScale, up, down } = useTheme();
  const arrow = useChevron(open, 200);
  const collapse = useCollapseAuto(open, 250);
  const isSell = /卖/.test(rec.t);

  return (
    <View>
      <ScalePressable
        onPress={onToggle}
        scale={0.99}
        duration={120}
        style={[
          st.recRow,
          !first && { borderTopWidth: 1, borderTopColor: colors.rowLine },
        ]}
      >
        {/* `.ld-ic` —— 32×32 圆形图标 */}
        <View style={[st.recIcon, { backgroundColor: isSell ? down : up }]}>
          <Text style={st.recIconText}>{isSell ? '卖' : '买'}</Text>
        </View>

        {/* `.frow .nm` —— 名称 + 代码 / 副标 */}
        <View style={{ flex: 1 }}>
          {/* `.frow .nm b{ font-size:14px; font-weight:500; display:block }` */}
          <Text style={[st.recTitle, { color: colors.t1, fontSize: 14 * fontScale }]}>
            {rec.name}{' '}
            {/* 原型 `<small style="display:inline">` —— 代码内联显示 */}
            <Text style={{ color: '#98A1B2', fontSize: 11 * fontScale }}>{rec.code}</Text>
          </Text>
          {/* `.frow .nm small{ font-size:11px; color:#98A1B2 }` */}
          <Text style={{ color: '#98A1B2', fontSize: 11 * fontScale, marginTop: 2 }}>
            {rec.t} {rec.n.toLocaleString('en-US')} 股 @ {rec.p} · {hms(rec.ts)}
          </Text>
        </View>

        {/* `.frow .fr` —— 右侧金额 */}
        <View style={st.recRight}>
          {/* `.fe-it .fr b{ color:var(--ink); font-weight:600 }` */}
          <Text style={[st.recFee, { color: colors.ink, fontSize: 13 * fontScale }]}>
            -{fmtMoney(rec.total)}
          </Text>
          {/* `.frow .fr small{ display:block; font-size:10.5px; color:#98A1B2 }` */}
          <Text style={[st.recAmt, { color: '#98A1B2', fontSize: 10.5 * fontScale }]}>
            成交额 {fmtMoney(rec.amt)}
          </Text>
        </View>

        {/*
         * `.fe-ar` —— 折叠 90deg → 展开 -90deg。
         *
         * ⚠️ 原型 `<i class="fe-ar">›</i>` 是 `.frow` 的**第 4 个 flex 子元素**，
         *    与 `.fr` **平级**（不是 `.fr` 内部）。
         *    若把它塞进 `.fr` 里，右侧列会变成 3 行 → 行高 81px（原型 63px）。
         */}
        <Animated.Text style={[st.recArrow, { color: '#C3C9D3' }, arrow]}>›</Animated.Text>
      </ScalePressable>

      {/* `.fe-dt` —— 展开的逐项费用 */}
      <Animated.View style={collapse.style}>
        <View
          onLayout={(e) => collapse.onLayout(e.nativeEvent.layout.height)}
          style={[st.feeBoxWrap, collapse.innerStyle]}
        >
          <View style={[st.feeBox, { backgroundColor: colors.tint }]}>
            {rec.items.map((f) => (
              <View key={f.name} style={st.kvr}>
                <Text style={[st.kvrLabel, { color: '#98A1B2', fontSize: 12.5 * fontScale }]}>
                  {f.name}
                </Text>
                <Text style={[st.kvrValue, { color: colors.t1, fontSize: 12.5 * fontScale }]}>
                  {fmtMoney(f.amount)}
                </Text>
              </View>
            ))}
            {/* 合计行 —— 原型 `<div class="kvr" style="font-weight:600">` */}
            <View style={st.kvr}>
              <Text style={[st.kvrLabel, st.kvrTotalLabel, { color: colors.ink, fontSize: 12.5 * fontScale }]}>
                合计
              </Text>
              <Text style={[st.kvrValue, st.kvrTotalValue, { color: colors.t1, fontSize: 12.5 * fontScale }]}>
                {fmtMoney(rec.total)} {rec.cur}
              </Text>
            </View>
          </View>
        </View>
      </Animated.View>
    </View>
  );
}
