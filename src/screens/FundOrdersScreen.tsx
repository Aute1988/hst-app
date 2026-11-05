/**
 * 充值 / 提现订单 —— 用户需求 1 / 2
 *
 * 三个页面共用本组件（通过路由参数 `kind` 区分）：
 *   - `kind='deposit'` → 「充值订单」：充值金额 / 是否到账 / 充值时间 / 审核中·已到账
 *   - `kind='withdraw'` → 「提现订单」：提现金额 / 是否到账 / 提现时间 / 到账时间 / 审核中·已到账
 *   - `kind='all'` → 「资金记录」（用户需求 2）：**提现 + 充值全部记录**合并，按时间倒序
 *
 * 入口：
 *   - 「资金存入」页右上角「我的订单」按钮
 *   - 「资金提取」页右上角「我的订单」按钮
 *   - 「我的」页菜单「资金记录」（用户需求 2）
 *
 * ⚠️ 与「我的订单」页（`MyOrdersScreen`）的**交易订单**不同 ——
 *    这里只展示**出入金**流水，不含股票委托。
 */
import React, { useMemo } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { cardShadowCss } from '../theme/shadows';
import { NavBar } from '../components/ui';
import { useAppStore } from '../store/useAppStore';
import { fmtMoney } from '../utils/format';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Rt = RouteProp<RootStackParamList, 'FundOrders'>;

export type FundOrderKind = 'deposit' | 'withdraw' | 'all';

/** 统一出入金记录（用于 `kind='all'` 的资金记录页） */
interface UnifiedFundRecord {
  id: string;
  /** 记录类型：充值 / 提现 */
  type: 'deposit' | 'withdraw';
  currency: string;
  amount: number;
  fee: number;
  method: string;
  network?: string;
  status: string;
  createdAt: number;
  arrivedAt?: number;
}

/** 格式化时间：MM-DD HH:mm */
function fmtTime(ts: number): string {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function FundOrdersScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Rt>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, down } = useTheme();

  const kind: FundOrderKind = route.params?.kind ?? 'deposit';
  const isDeposit = kind === 'deposit';
  const isWithdraw = kind === 'withdraw';
  /** `kind='all'` → 「资金记录」（用户需求 2）：充值 + 提现全部记录 */
  const isAll = kind === 'all';

  const depositOrders = useAppStore((s) => s.depositOrders);
  const withdrawOrders = useAppStore((s) => s.withdrawOrders);

  const title = isDeposit ? '充值订单' : isWithdraw ? '提现订单' : '资金记录';

  const list = isDeposit ? depositOrders : withdrawOrders;

  /**
   * ⚠️ 用户需求 2：资金记录 = **提现 + 充值的所有记录**，
   *    按创建时间**倒序**合并。
   */
  const allRecords = useMemo<UnifiedFundRecord[]>(() => {
    if (!isAll) return [];
    const dep: UnifiedFundRecord[] = depositOrders.map((o) => ({
      id: o.id,
      type: 'deposit',
      currency: o.currency,
      amount: o.amount,
      fee: o.fee,
      method: o.method,
      network: o.network,
      status: o.status,
      createdAt: o.createdAt,
      arrivedAt: o.arrivedAt,
    }));
    const wdr: UnifiedFundRecord[] = withdrawOrders.map((o) => ({
      id: o.id,
      type: 'withdraw',
      currency: o.currency,
      amount: o.amount,
      fee: o.fee,
      method: o.method,
      network: o.network,
      status: o.status,
      createdAt: o.createdAt,
      arrivedAt: o.arrivedAt,
    }));
    return [...dep, ...wdr].sort((a, b) => b.createdAt - a.createdAt);
  }, [isAll, depositOrders, withdrawOrders]);

  /** 状态文案 —— 充值：审核中 / 已到账；提现：待审核 / 已到账（已取消不展示在此页的「是否到账」列） */
  const statusText = (status: string) => {
    if (status === 'arrived') return '已到账';
    if (status === 'reviewing') return '审核中';
    if (status === 'cancelled') return '已取消';
    return status;
  };

  /** 状态配色 */
  const statusColor = (status: string) => {
    if (status === 'arrived') return down;
    if (status === 'reviewing') return '#E8A33A';
    return '#A3ABBA';
  };

  /**
   * 汇总数据 —— `kind='all'` 时统计**全部**出入金记录，
   *   否则只统计当前单一类型的列表。
   */
  const statList = isAll ? allRecords : list;

  const total = useMemo(
    () => statList.filter((o) => o.status === 'arrived').reduce((s, o) => s + o.amount, 0),
    [statList],
  );
  const pendingCount = useMemo(
    () => statList.filter((o) => o.status === 'reviewing').length,
    [statList],
  );

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title={title} onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
      >
        {/* 汇总卡 —— `.fcard.fp` 风格 */}
        <View
          style={[
            st.fcard,
            { backgroundColor: colors.card, boxShadow: cardShadowCss(colors.isDark) },
          ]}
        >
          <View style={st.summaryRow}>
            <View style={st.summaryCell}>
              <Text style={[st.sumLabel, { color: '#98A1B2', fontSize: 12 * fontScale }]}>
                {isAll ? '记录总数' : '订单总数'}
              </Text>
              <Text style={[st.sumValue, { color: colors.t1, fontSize: 18 * fontScale }]}>
                {statList.length}
              </Text>
            </View>
            <View style={st.summaryCell}>
              <Text style={[st.sumLabel, { color: '#98A1B2', fontSize: 12 * fontScale }]}>
                审核中
              </Text>
              <Text style={[st.sumValue, { color: '#E8A33A', fontSize: 18 * fontScale }]}>
                {pendingCount}
              </Text>
            </View>
            <View style={st.summaryCell}>
              <Text style={[st.sumLabel, { color: '#98A1B2', fontSize: 12 * fontScale }]}>
                已到账金额
              </Text>
              <Text style={[st.sumValue, { color: colors.t1, fontSize: 18 * fontScale }]}>
                {fmtMoney(total)}
              </Text>
            </View>
          </View>
        </View>

        {statList.length === 0 ? (
          <View
            style={[
              st.empty,
              { backgroundColor: colors.isDark ? colors.card : 'transparent' },
            ]}
          >
            <Text
              style={{
                color: colors.isDark ? colors.t1 : colors.t3,
                fontSize: 13.5 * fontScale,
                textAlign: 'center',
              }}
            >
              {isAll ? '暂无资金记录' : `暂无${isDeposit ? '充值' : '提现'}订单`}
            </Text>
            <Text
              style={{
                color: colors.isDark ? colors.t1 : colors.t3,
                fontSize: 12 * fontScale,
                textAlign: 'center',
              }}
            >
              {isAll
                ? '在「资金存入」/「资金提取」页提交后可在此查看'
                : `在「${isDeposit ? '资金存入' : '资金提取'}」页提交后可在此查看`}
            </Text>
          </View>
        ) : (
          <View
            style={[
              st.fcard,
              { backgroundColor: colors.card, boxShadow: cardShadowCss(colors.isDark) },
            ]}
          >
            {statList.map((o, idx) => {
              const first = idx === 0;
              const c = statusColor(o.status);
              const isUsdt = o.method === 'usdt';
              /** ⚠️ 用户需求 2：资金记录页要区分充值 / 提现 */
              const oType = isAll
                ? (o as UnifiedFundRecord).type
                : isDeposit
                  ? ('deposit' as const)
                  : ('withdraw' as const);
              const isDep = oType === 'deposit';
              return (
                <View
                  key={o.id}
                  style={[st.frow, { borderTopColor: colors.line }, first && { borderTopWidth: 0 }]}
                >
                  <View style={st.nm}>
                    <Text style={[st.nmTitle, { color: colors.t1, fontSize: 14 * fontScale }]}>
                      <Text style={[st.sdTag, { backgroundColor: c }]}>
                        {isUsdt ? '链上' : isDep ? '充值' : '提现'}
                      </Text>
                      {o.currency}
                      {isUsdt && o.network ? ` · ${o.network}` : ''}
                    </Text>

                    {/* ⚠️ 用户需求 1 / 2：充值时间 / 提现时间 */}
                    <Text style={[st.nmSub, { color: '#98A1B2', fontSize: 11 * fontScale }]}>
                      {isDep ? '充值时间' : '提现时间'} {fmtTime(o.createdAt)}
                    </Text>

                    {/* ⚠️ 用户需求 2：到账时间（已到账时才有） */}
                    {!isDep && o.arrivedAt ? (
                      <Text style={[st.nmSub, { color: '#98A1B2', fontSize: 11 * fontScale }]}>
                        到账时间 {fmtTime(o.arrivedAt)}
                      </Text>
                    ) : null}
                  </View>

                  <View style={st.fr}>
                    {/* ⚠️ 用户需求 1 / 2：充值金额 / 提现金额（带明确字段名） */}
                    <Text style={[st.frLabel, { color: '#98A1B2', fontSize: 10.5 * fontScale }]}>
                      {isDep ? '充值金额' : '提现金额'}
                    </Text>
                    <Text style={[st.frMain, { color: colors.t1, fontSize: 13 * fontScale }]}>
                      {fmtMoney(o.amount)} {o.currency}
                    </Text>
                    {/* ⚠️ 用户需求 1 / 2：充值是否到账 / 提现是否到账（带明确字段名） */}
                    <Text style={[st.odSt, { color: c, fontSize: 10.5 * fontScale }]}>
                      {isDep ? '充值是否到账：' : '提现是否到账：'}
                      {statusText(o.status)}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },

  /** `.fcard{ margin:10px 12px 0; background:#fff; border-radius:14px; box-shadow:var(--sh1),var(--hl); overflow:hidden }` */
  fcard: {
    marginHorizontal: 12,
    marginTop: 10,
    borderRadius: 14,
    overflow: 'hidden',
  },

  /** 汇总行 */
  summaryRow: { flexDirection: 'row', padding: 14 },
  summaryCell: { flex: 1 },
  sumLabel: { marginBottom: 4 },
  sumValue: { fontWeight: '600' },

  /** `.frow{ display:flex; align-items:center; gap:10px; padding:12px 14px; border-top:1px solid rgba(120,135,165,.1); font-size:13px }` */
  frow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderTopWidth: 1,
  },

  nm: { flex: 1, minWidth: 0 },
  nmTitle: { fontWeight: '500' },
  nmSub: { marginTop: 2 },

  /** `.sd{ font-style:normal; font-size:10px; padding:1px 4px; border-radius:3px; margin-right:6px; color:#fff!important }` */
  sdTag: {
    fontSize: 10,
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 3,
    marginRight: 6,
    color: '#FFFFFF',
    overflow: 'hidden',
  },

  fr: { alignItems: 'flex-end' },
  /** 字段名（充值金额 / 提现金额） */
  frLabel: { marginBottom: 2 },
  frMain: { fontVariant: ['tabular-nums'], letterSpacing: 0.2 },
  odSt: { fontWeight: '600', marginTop: 2 },

  /** `.empty{ text-align:center; padding:44px 0 60px; color:#999; font-size:13.5px }` */
  empty: { alignItems: 'center', paddingTop: 44, paddingBottom: 60 },
});
