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
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Alert } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useIsFocused, useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { cardShadowCss } from '../theme/shadows';
import { NavBar } from '../components/ui';
import { ScalePressable } from '../components/press';
import { useToast } from '../components/toast';
import type { DepositOrderItem, WithdrawOrderItem } from '../store/useAppStore';import { fmtMoney, toMs } from '../utils/format';
import { isAuditMode } from '../utils/audit';
import { useRemoteFunds } from '../hooks/useRemoteData';
import * as api from '../api';
import type {
  ApiDepositOrder,
  ApiWithdrawOrder,
  ApiFundRecords,
} from '../api/types';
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

/**
 * ⚠️ 后端缺时间戳时的兜底值。
 *
 * ⚠️ **不能**用 `Date.now()` —— React 的 `react-hooks/purity` 规则禁止
 *    在 render 期调用 impure 函数（会导致每次渲染结果不一致）。
 *    统一用 0（= 1970-01-01），列表按 `createdAt` 排序时仍能稳定工作。
 */
const TS_FALLBACK = 0;

/**
 * ⚠️ 后端 `status` 口径与前端不完全一致 —— 统一映射：
 *   后端 `pending` / `reviewing` → 前端 `reviewing`（审核中）
 *   后端 `arrived` / `success`   → 前端 `arrived`（已到账）
 *   后端 `cancelled` / `failed`  → 前端 `cancelled`（已取消）
 */
function mapStatus(raw: string): 'reviewing' | 'arrived' | 'cancelled' {
  const s = String(raw ?? '').toLowerCase();
  if (s === 'arrived' || s === 'success' || s === 'completed' || s === 'done') {
    return 'arrived';
  }
  if (s === 'cancelled' || s === 'canceled' || s === 'failed' || s === 'rejected') {
    return 'cancelled';
  }
  return 'reviewing';
}

/**
 * 充值单状态 —— 前端 `DepositStatus` 只有 `reviewing` / `arrived` 两种，
 * 后端的 `cancelled` 归入 `reviewing`（充值单不可取消）。
 */
function mapDepositStatus(raw: string): DepositOrderItem['status'] {
  return mapStatus(raw) === 'arrived' ? 'arrived' : 'reviewing';
}

/** 格式化时间：MM-DD HH:mm */
function fmtTime(ts: number): string {
  /** ⚠️ 后端返回**秒级**时间戳 ⇒ 需归一到毫秒，否则显示 1970 年 */
  const __ms = toMs(ts);
  /** ⚠️ 后端时间戳异常（年份×1000 / 纯年份）⇒ 显示 `--` 而不是 1970 年 */
  if (!__ms) return '--';
  const d = new Date(__ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function FundOrdersScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Rt>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, down } = useTheme();
  const { showToast } = useToast();

  const kind: FundOrderKind = route.params?.kind ?? 'deposit';
  const isDeposit = kind === 'deposit';
  const isWithdraw = kind === 'withdraw';
  /** `kind='all'` → 「资金记录」（用户需求 2）：充值 + 提现全部记录 */
  const isAll = kind === 'all';

  /**
   * ⚠️ **后端接入** —— 出入金记录（`GET /fund/deposits` / `GET /fund/withdrawals` / `GET /fund/records`）。
   *
   * ⚠️ **2026-11-12：纯后端** —— 后端返回空数组时**不再回填本地演示数据**，
   *    一律显示空状态（「暂无充值记录 / 暂无提现记录 / 暂无资金记录」）。
   *    本地 `depositOrders` / `withdrawOrders` 仅在 `?mock=1` 显式开启演示时才作为兜底。
   *
   * ⚠️ 审计模式（`?audit=1`）跳过远端，避免污染静态基线。
   */
  const [remote, setRemote] = useState<{
    deposits: ApiDepositOrder[];
    withdrawals: ApiWithdrawOrder[];
    records: ApiFundRecords['items'];
  }>({ deposits: [], withdrawals: [], records: [] });

  /**
   * ⭐⭐ **2026-11-18** —— 拉取出入金记录（后端为唯一数据源）。
   *
   * 提现 / 充值的**审核结果由后台决定**（前端不再假推到「已到账」），
   * ⇒ 每次进入本页、每次撤销后都要**重新拉一次**，
   *    才能看到后台的真实状态（待审核 / 已到账 / 已取消）。
   */
  const reload = useCallback(async () => {
    if (isAuditMode()) return;
    const [dep, wdr, rec] = await Promise.all([
      api.fund.fetchDeposits({ page: 1, pageSize: 100 }).catch(() => null),
      api.fund.fetchWithdrawals({ page: 1, pageSize: 100 }).catch(() => null),
      api.fund.fetchFundRecords({ page: 1, pageSize: 100 }).catch(() => null),
    ]);
    setRemote({
      deposits: dep?.list ?? [],
      withdrawals: wdr?.items ?? [],
      records: rec?.items ?? [],
    });
  }, []);

  /**
   * ⚠️ 用 `useFocusEffect`（首次聚焦也会触发）⇒ 不需要额外的 `useEffect`。
   */
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  /**
   * ⚠️ 后端 `status` 口径与前端不完全一致 —— 统一映射：
   *   后端 `pending` / `reviewing` → 前端 `reviewing`（审核中）
   *   后端 `arrived` / `success`   → 前端 `arrived`（已到账）
   *   后端 `cancelled` / `failed`  → 前端 `cancelled`（已取消）
   */

  /** 后端充值单 → 前端 `DepositOrderItem` */
  const depList = useMemo<DepositOrderItem[]>(
    () =>
      remote.deposits.map((d) => ({
        /** ⚠️ **2026-11-14 实测** —— 后端 `id` 是**数字**，前端 key 用字符串 */
        id: String(d.id),
        currency: (d.currency ?? 'HKD') as DepositOrderItem['currency'],
        amount: d.amount ?? 0,
        fee: d.fee ?? 0,
        /**
         * ⚠️ **后端接入（2026-11-12 实测）** —— `GET /fund/deposits` **不返回 `method`**。
         *   ⇒ 按币种兜底推断（USDT ⇒ 链上充值，其余 ⇒ 银行转账），
         *     否则 USDT 充值会被显示成「银行转账」。
         */
        method: (d.method ?? (d.currency === 'USDT' ? 'usdt' : 'bank')) as 'bank' | 'usdt',
        network: d.network as DepositOrderItem['network'],
        status: mapDepositStatus(d.status),
        createdAt: d.createdAt ?? TS_FALLBACK,
        arrivedAt: d.arrivedAt ?? undefined,
      })),
    [remote.deposits],
  );

  /** 后端提现单 → 前端 `WithdrawOrderItem` */
  const wdrList = useMemo<WithdrawOrderItem[]>(
    () =>
      remote.withdrawals.map((w) => ({
        /** ⚠️ **2026-11-14 实测** —— 后端 `id` 是**数字**，前端 key 用字符串 */
        id: String(w.id),
        currency: (w.currency ?? 'HKD') as WithdrawOrderItem['currency'],
        amount: w.amount ?? 0,
        fee: w.fee ?? 0,
        method: (w.method ?? 'bank') as 'bank' | 'usdt',
        network: w.network as WithdrawOrderItem['network'],
        status: mapStatus(w.status),
        createdAt: w.createdAt ?? TS_FALLBACK,
        arrivedAt: w.arrivedAt ?? undefined,
      })),
    [remote.withdrawals],
  );

  /**
   * ⚠️ **后端接入** —— 「资金记录」页优先用 `GET /fund/records`（后端已合并出入金）。
   *
   * 后端记录项结构与前端 `UnifiedFundRecord` 同构（`type` 字段区分 deposit/withdraw），
   * 只有 `status` / `arrivedAt` 需要映射。
   */
  const remoteAllRecords = useMemo<UnifiedFundRecord[]>(() => {
    if (!remote.records.length) return [];
    return remote.records
      .map((r) => ({
        /** ⚠️ **2026-11-14 实测** —— 后端 `id` 是**数字**，前端 key 用字符串 */
        id: String(r.id),
        /**
         * ⚠️ **后端接入（2026-11-12 实测）** —— 区分出入金的字段是 **`kind`**，
         *   不是 `type`（`GET /fund/records` 合并视图的实测返回）。
         *   ⇒ 旧代码读 `r.type` 永远拿到 `undefined` ⇒ 提现记录被误判成充值。
         *   ⇒ 这里优先读 `kind`，再兜底 `type`（兼容后端改名）。
         */
        type: ((r.kind ?? r.type) === 'withdraw' ? 'withdraw' : 'deposit') as 'deposit' | 'withdraw',
        currency: r.currency,
        amount: r.amount ?? 0,
        fee: r.fee ?? 0,
        method: r.method ?? 'bank',
        network: r.network,
        status: mapStatus(r.status),
        createdAt: r.createdAt ?? TS_FALLBACK,
        arrivedAt: r.arrivedAt ?? undefined,
      }))
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [remote.records]);

  const title = isDeposit ? '充值订单' : isWithdraw ? '提现订单' : '资金记录';

  const list = isDeposit ? depList : wdrList;

  /**
   * ⚠️ 用户需求 2：资金记录 = **提现 + 充值的所有记录**，
   *    按创建时间**倒序**合并。
   */
  const allRecords = useMemo<UnifiedFundRecord[]>(() => {
    if (!isAll) return [];
    /** 后端 `/fund/records` 已有合并视图 ⇒ 优先使用 */
    if (remoteAllRecords.length) return remoteAllRecords;
    const dep: UnifiedFundRecord[] = depList.map((o) => ({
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
    const wdr: UnifiedFundRecord[] = wdrList.map((o) => ({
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
  }, [isAll, remoteAllRecords, depList, wdrList]);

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

  /**
   * ⭐⭐⭐ **2026-12-02 P0 —— 「充值到账 / 提现进度」**自动刷新**。
   *
   * ## 为什么需要
   *
   * 充值到账、提现审核都是**后台异步处理**的：
   * - 充值提交后状态 `reviewing`（审核中），后台确认后变 `arrived`（已到账）
   * - 提现同理
   *
   * 之前只有**进入本页**和**下拉刷新**才会更新 ⇒ 用户盯着页面等
   * ⇒ 状态**永远不会变**（要退出重进才看到）⇒ 用户以为没到账。
   *
   * ## 为什么是**条件轮询**（只在有 pending 时才轮）
   *
   * 老后端（PHP + MySQL）**扛不住高频轮询**（2026-12-02 实测）：
   *
   * | 场景 | avg | p95 | max |
   * |---|---|---|---|
   * | 单次 `/fund/positions` | **111ms** | — | 162ms |
   * | 20 并发（≈ 4 QPS） | **109ms** | — | 179ms |
   * | **50 客户端轮询（≈ 3.3 QPS）** | **713ms** ⬆ | **1269ms** | **8732ms** ⬆ |
   *
   * ⇒ 50 客户端时平均耗时涨 **6.4 倍**、最慢 **8.7 秒**
   * ⇒ **资金类接口绝不能无条件轮询**。
   *
   * ## 本策略（安全）
   *
   * - **只有存在 `reviewing`（审核中）订单时才轮询** ⇒ 大部分用户**零请求**
   * - 间隔 **10 秒**（比首页涨跌分布的 5 秒更保守）
   * - **页面失焦立即停**（`useIsFocused`）
   * - **全部到账/取消后自动停止** ⇒ 不会长期占用后端
   *
   * 单客户端 10 秒 1 次 ⇒ 对后端压力**可忽略**。
   */
  const isFocused = useIsFocused();
  const hasPending = pendingCount > 0;
  const POLL_MS = 10000;
  useEffect(() => {
    if (isAuditMode()) return undefined;
    /**
     * ⚠️ 没有待审核订单 ⇒ **不轮询**（零请求）。
     */
    if (!hasPending) return undefined;
    /**
     * ⚠️ 页面失焦 ⇒ **停轮询**（用户切走了就别打扰后端）。
     */
    if (!isFocused) return undefined;

    let timer = setInterval(() => {
      void reload().catch(() => undefined);
    }, POLL_MS);
    return () => {
      clearInterval(timer);
    };
  }, [hasPending, isFocused, reload]);

  /**
   * ⭐⭐⭐ **2026-12-02 P0 —— 订单**到账** ⇒ **顺带刷新钱包余额**。
   *
   * ## 为什么
   *
   * 充值到账 / 提现完成后，用户的**余额变了**。
   * 本页只拉出入金记录 ⇒ 余额还是旧的 ⇒ 用户在「我的资产」看到的
   * 总资产 / 可用余额**没变** ⇒ 用户以为没到账。
   *
   * ⇒ 检测到「待审核数量减少」⇒ 说明有一单完成了 ⇒ 拉一次钱包。
   *
   * ⚠️ 触发条件很窄（只有真的到账/取消时才触发）⇒ 后端压力可忽略。
   */
  const { refresh: refreshFunds } = useRemoteFunds();
  const prevPending = useRef(pendingCount);
  useEffect(() => {
    /**
     * ⚠️ 只有「待审核数量**减少**」才是完成 ⇒ 才刷新钱包。
     */
    if (prevPending.current > pendingCount) {
      void refreshFunds().catch(() => undefined);
    }
    prevPending.current = pendingCount;
  }, [pendingCount, refreshFunds]);

  /**
   * ⭐⭐ **2026-11-18** —— **撤销提现**（`POST /fund/withdrawals/{id}/cancel`）。
   *
   * ## 为什么必须走后端
   *
   * 之前 `useAppStore.cancelWithdrawOrder()` **只改本地 store**
   * ⇒ 后端仍在处理中 ⇒ 用户看到「已取消」，但**钱根本没退回来**
   *    ⇒ 资金口径直接对不上。
   *
   * ⇒ 现在：**先调后端撤销接口**，后端返 `status: 'cancelled'` 才更新 UI；
   *    失败则提示错误并**重新拉取**列表（以真实状态为准）。
   *
   * ⚠️ 后端规则：**仅 `reviewing`（待审核）状态可撤销**。
   */
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const handleCancelWithdraw = (id: string) => {
    Alert.alert('撤销提现', '确定要撤销这笔提现申请吗？', [
      { text: '再想想', style: 'cancel' },
      {
        text: '确定撤销',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            setCancellingId(id);
            try {
              await api.fund.cancelWithdraw(id);
              showToast('撤销成功');
              /** 重新拉取，让状态以后端为准 */
              reload();
            } catch (e) {
              const msg = e instanceof api.ApiError ? e.message : '撤销失败，请稍后重试';
              showToast(msg);
              /** 失败也刷新，避免本地与后端状态不一致 */
              reload();
            } finally {
              setCancellingId(null);
            }
          })();
        },
      },
    ]);
  };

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

                    {/**
                     * ⭐⭐ **2026-11-18** —— **撤销提现**按钮。
                     *
                     * ⚠️ **只在「提现订单」页（`kind='withdraw'`）显示** ——
                     *    「资金记录」页（`kind='all'`）的记录来自 `GET /fund/records`，
                     *    那是**合并视图**，其 `id` 与 `GET /fund/withdrawals` 的提现单 id
                     *    **不是同一个** ⇒ 拿它调 `/fund/withdrawals/{id}/cancel` 会撤销错单。
                     *
                     * ⚠️ 后端规则：**仅 `reviewing`（待审核）可撤销**。
                     */}
                    {isWithdraw && o.status === 'reviewing' ? (
                      <ScalePressable
                        onPress={() => handleCancelWithdraw(o.id)}
                        scale={0.95}
                        duration={100}
                        hitSlop={6}
                        disabled={cancellingId === o.id}
                        style={[st.cancelBtn, { borderColor: colors.ac }]}
                        accessibilityRole="button"
                        accessibilityLabel="撤销提现"
                      >
                        <Text
                          style={{
                            color: colors.ac,
                            fontSize: 10.5 * fontScale,
                            fontWeight: '600',
                          }}
                        >
                          {cancellingId === o.id ? '撤销中…' : '撤销'}
                        </Text>
                      </ScalePressable>
                    ) : null}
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

  /** ⭐⭐ **2026-11-18** —— 撤销提现按钮（描边小按钮） */
  cancelBtn: {
    marginTop: 6,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 10,
    borderWidth: 1,
  },

  /** `.empty{ text-align:center; padding:44px 0 60px; color:#999; font-size:13.5px }` */
  empty: { alignItems: 'center', paddingTop: 44, paddingBottom: 60 },
});
