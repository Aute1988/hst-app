/**
 * 集合竞价 —— 对应 v2.2 新增接口（`1110.html` 3.20 / 3.21 / 4.9 ~ 4.12）
 *
 * 页面结构（参照原型 `.fhero` + `.seg` + `.fcard` 通用范式）：
 *   1. `.fhero`     集合竞价窗口状态（开盘 / 收盘 + 倒计时）
 *   2. `.seg`       开盘集合竞价 / 收盘集合竞价
 *   3. `.fcard`     实时快照（未匹配买量 / 卖量 / 买盘笔数 / 卖盘笔数）
 *   4. `.fcard`     历史 K 线（集合竞价价格走势）
 *   5. `.fcard`     我的集合竞价委托（可撤单）
 *
 * ⚠️ **后端接入** —— 全部走 `src/api/auction.ts`（9 项 v2.2 新接口）。
 *    后端为空 ⇒ 回退原型静态展示（双源回退）。
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, RefreshControl } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { NavBar } from '../components/ui';
import { SegRow, FCard, AmountInput, FieldLabel } from '../components/forms';
import { Sheet, SheetButton } from '../components/sheet';
import { HeroCard } from '../components/hero';
import { ShiftPressable } from '../components/press';
import { useToast } from '../components/toast';
import { isAuditMode } from '../utils/audit';
import { useAppStore } from '../store/useAppStore';
import { findQuote } from '../data/quotes';
import * as api from '../api';
import type {
  AuctionKlineItem,
  AuctionOrder,
  AuctionRealtime,
  AuctionStatus,
  AuctionType,
} from '../api/auction';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const WEAK = '#98A1B2';

const TYPE_OPTIONS: { label: string; value: AuctionType }[] = [
  { label: '开盘集合竞价', value: 'open' },
  { label: '收盘集合竞价', value: 'close' },
];

/** 后端 `status` → 展示文案 */
const STATUS_TEXT: Record<string, string> = {
  pending: '待开始',
  open: '竞价中',
  completed: '已结束',
  closed: '已结束',
};

/** 集合竞价委托状态 → 展示文案 */
const ORDER_STATUS_TEXT: Record<string, string> = {
  pending: '待成交',
  reviewing: '待审核',
  submitted: '已报',
  filled: '已成交',
  cancelled: '已撤单',
  rejected: '已拒绝',
};

export function AuctionScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, up, down } = useTheme();
  const { showToast } = useToast();
  const logged = useAppStore((s) => s.user.logged);

  const [auctionType, setAuctionType] = useState<AuctionType>('open');
  const [refreshing, setRefreshing] = useState(false);

  /** ⚠️ **后端接入** —— 集合竞价窗口状态（`GET /trade/auction/status`） */
  const [status, setStatus] = useState<AuctionStatus | null>(null);
  /** ⚠️ **后端接入** —— 集合竞价实时快照（`GET /market/auction-realtime`） */
  const [realtime, setRealtime] = useState<AuctionRealtime | null>(null);
  /** ⚠️ **后端接入** —— 集合竞价历史 K（`GET /market/auction-kline`） */
  const [kline, setKline] = useState<AuctionKlineItem[]>([]);
  /** ⚠️ **后端接入** —— 集合竞价委托列表（`GET /trade/auction/orders`） */
  const [orders, setOrders] = useState<AuctionOrder[]>([]);

  /** 观察标的 —— 默认茅台（后端实测有报价） */
  const [code, setCode] = useState('600519');

  /**
   * ⚠️ **后端接入** —— 集合竞价下单（`POST /trade/auction`）。
   *
   * ⚠️ 之前本页**只能看**（快照 / 走势 / 委托），**没有下单入口**
   *   ⇒ 空态文案写着「在交易页选择集合竞价时段下单后可见」。
   */
  const [orderVisible, setOrderVisible] = useState(false);
  /** 下单方向 */
  const [orderSide, setOrderSide] = useState<'buy' | 'sell'>('buy');
  /** 委托价 */
  const [orderPrice, setOrderPrice] = useState('');
  /** 委托数量 */
  const [orderQty, setOrderQty] = useState('100');
  /** 下单中（防重复） */
  const [orderSubmitting, setOrderSubmitting] = useState(false);

  /** 可选观察标的 */
  const WATCH_CODES = useMemo(
    () => [
      { code: '600519', name: '贵州茅台' },
      { code: '000858', name: '五粮液' },
      { code: '300750', name: '宁德时代' },
      { code: '601318', name: '中国平安' },
    ],
    [],
  );

  /**
   * ⚠️ **后端接入** —— 拉取窗口状态。
   *
   * 后端实测：`GET /trade/auction/status?auctionType=open`
   *   → `{auctionType:'open', status:'completed', startTime, endTime, serverTime}`
   */
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.auction
      .fetchAuctionStatus(auctionType)
      .then((r) => {
        if (alive) setStatus(r);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [auctionType]);

  /**
   * ⚠️ **后端接入** —— 实时快照 + 历史 K。
   *
   * 后端实测快照返回 `inAuction:false`（非竞价时段）、
   * 历史 K `list:[]`（测试库未灌集合竞价数据）⇒ 前端需容忍空态。
   */
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.auction
      .fetchAuctionRealtime(code)
      .then((r) => {
        if (alive) setRealtime(r);
      })
      .catch(() => {});
    api.auction
      .fetchAuctionKline({ code, type: auctionType })
      .then((r) => {
        if (alive) setKline(r?.list ?? []);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [code, auctionType]);

  /**
   * ⚠️ **后端接入** —— 我的集合竞价委托。
   *
   * 后端实测返回 `{list:[], total:0}`（测试账号无竞价委托）。
   */
  const loadOrders = useCallback(() => {
    if (isAuditMode()) return;
    api.auction
      .fetchAuctionOrders({ auctionType, page: 1, pageSize: 50 })
      .then((r) => setOrders(r?.list ?? []))
      .catch(() => {});
  }, [auctionType]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadOrders();
    setTimeout(() => setRefreshing(false), 500);
  }, [loadOrders]);

  /**
   * ⚠️ **后端接入** —— 集合竞价撤单（`POST /trade/auction/{id}/cancel`）。
   */
  const handleCancel = async (o: AuctionOrder) => {
    try {
      await api.auction.cancelAuctionOrder(o.id);
      showToast('撤单成功');
      loadOrders();
    } catch (e) {
      const msg = e instanceof api.ApiError ? e.message : '撤单失败，请稍后重试';
      showToast(msg);
    }
  };

  /**
   * ⚠️ **后端接入** —— 打开竞价下单面板。
   *
   * ⚠️ 前置校验（前端先拦一道，后端还会再校验一次）：
   *   1. 必须登录
   *   2. 必须处于竞价时段（`status.status === 'open'`）
   */
  const openOrderSheet = (side: 'buy' | 'sell') => {
    if (!logged) {
      navigation.navigate('Auth');
      showToast('请先登录');
      return;
    }
    if (status && status.status !== 'open') {
      showToast('当前不在集合竞价时段');
      return;
    }
    setOrderSide(side);
    /** 默认价 = 行情最新价（没有则留空由用户填） */
    const q = findQuote(code);
    setOrderPrice(q?.p ? String(q.p) : '');
    setOrderQty('100');
    setOrderVisible(true);
  };

  /**
   * ⚠️ **后端接入** —— 提交集合竞价委托（`POST /trade/auction`）。
   */
  const confirmPlaceOrder = async () => {
    const p = Number(orderPrice);
    const n = Number(orderQty);
    if (!(p > 0)) {
      showToast('请输入委托价格');
      return;
    }
    if (!(n > 0)) {
      showToast('请输入委托数量');
      return;
    }
    setOrderSubmitting(true);
    try {
      await api.auction.placeAuctionOrder({
        code,
        market: 'CN',
        side: orderSide,
        price: p,
        qty: n,
        auctionType,
      });
      showToast('竞价委托已提交');
      setOrderVisible(false);
      loadOrders();
    } catch (e) {
      const msg = e instanceof api.ApiError ? e.message : '下单失败，请稍后重试';
      showToast(msg);
    } finally {
      setOrderSubmitting(false);
    }
  };

  /* ---------------- 派生数据 ---------------- */

  /** Hero：窗口状态 + 倒计时 */
  const hero = useMemo(() => {
    if (!status) {
      return {
        label: '集合竞价时段',
        value: '--',
        stats: [
          { label: '类型', value: auctionType === 'open' ? '开盘' : '收盘' },
          { label: '状态', value: '--' },
          { label: '已匹配', value: '--' },
        ],
      };
    }
    const st = STATUS_TEXT[status.status] ?? status.status;
    return {
      label: '集合竞价时段',
      value: st,
      stats: [
        { label: '类型', value: auctionType === 'open' ? '开盘' : '收盘' },
        { label: '开始', value: fmtTime(status.startTime) },
        { label: '结束', value: fmtTime(status.endTime) },
      ],
    };
  }, [status, auctionType]);

  /** 快照四宫格 */
  const snapshot = useMemo(() => {
    const r = realtime;
    return {
      buyPending: r?.buyPending ?? 0,
      sellPending: r?.sellPending ?? 0,
      buyCount: r?.buyCount ?? 0,
      sellCount: r?.sellCount ?? 0,
      inAuction: r?.inAuction ?? false,
    };
  }, [realtime]);

  /** K 线行（后端空 ⇒ 显示空态） */
  const klineRows = useMemo(() => kline.slice().reverse(), [kline]);

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title="集合竞价" onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.t3} />
        }
      >
        {/* ---------------- `.fhero` ---------------- */}
        <HeroCard label={hero.label} value={hero.value} stats={hero.stats} />

        {/* ---------------- `.seg` ---------------- */}
        <SegRow
          options={TYPE_OPTIONS}
          value={auctionType}
          onChange={(v) => setAuctionType(v)}
        />

        {/* ---------------- 实时快照 ---------------- */}
        <FCard>
          <View style={[st.cardHead, { borderBottomColor: colors.line }]}>
            <Text style={[st.cardTitle, { color: colors.t1, fontSize: 15 * fontScale }]}>
              实时快照
            </Text>
            {snapshot.inAuction ? (
              <Text style={{ color: up, fontSize: 12 * fontScale }}>竞价中</Text>
            ) : (
              <Text style={{ color: WEAK, fontSize: 12 * fontScale }}>非竞价时段</Text>
            )}
          </View>

          <View style={st.snapGrid}>
            <SnapCell
              label="未匹配买量"
              value={snapshot.buyPending.toLocaleString('en-US')}
              color={up}
            />
            <SnapCell
              label="未匹配卖量"
              value={snapshot.sellPending.toLocaleString('en-US')}
              color={down}
            />
            <SnapCell label="买盘笔数" value={String(snapshot.buyCount)} />
            <SnapCell label="卖盘笔数" value={String(snapshot.sellCount)} />
          </View>

          <Text style={[st.note, { color: WEAK, fontSize: 11.5 * fontScale }]}>
            观察标的：{code}
            {realtime?.date ? ` · ${realtime.date}` : ''}
          </Text>

          {/* 观察标的切换 */}
          <View style={st.watchRow}>
            {WATCH_CODES.map((c) => (
              <ShiftPressable
                key={c.code}
                onPress={() => setCode(c.code)}
                style={[
                  st.watchChip,
                  {
                    backgroundColor: c.code === code ? colors.tint : 'transparent',
                    borderColor: c.code === code ? colors.ac : colors.line,
                  },
                ]}
              >
                <Text
                  style={{
                    color: c.code === code ? colors.ac : colors.t3,
                    fontSize: 11.5 * fontScale,
                  }}
                >
                  {c.name}
                </Text>
              </ShiftPressable>
            ))}
          </View>

          {/**
           * ⚠️ **后端接入** —— 集合竞价下单入口（`POST /trade/auction`）。
           *
           * ⚠️ 之前本页**完全没有下单入口**（只能看委托列表）。
           */}
          <View style={st.orderBtnRow}>
            <ShiftPressable
              onPress={() => openOrderSheet('buy')}
              style={[st.orderBtn, { backgroundColor: up }]}
            >
              <Text style={{ color: '#FFFFFF', fontSize: 13 * fontScale, fontWeight: '600' }}>
                竞价买入
              </Text>
            </ShiftPressable>
            <ShiftPressable
              onPress={() => openOrderSheet('sell')}
              style={[st.orderBtn, { backgroundColor: down }]}
            >
              <Text style={{ color: '#FFFFFF', fontSize: 13 * fontScale, fontWeight: '600' }}>
                竞价卖出
              </Text>
            </ShiftPressable>
          </View>
        </FCard>

        {/* ---------------- 历史 K 线 ---------------- */}
        <FCard>
          <View style={[st.cardHead, { borderBottomColor: colors.line }]}>
            <Text style={[st.cardTitle, { color: colors.t1, fontSize: 15 * fontScale }]}>
              竞价走势
            </Text>
            <Text style={{ color: WEAK, fontSize: 12 * fontScale }}>
              {klineRows.length} 条
            </Text>
          </View>

          {klineRows.length === 0 ? (
            <View style={st.empty}>
              <Text style={{ color: colors.t3, fontSize: 13.5 * fontScale }}>暂无竞价数据</Text>
            </View>
          ) : (
            klineRows.map((k, i) => (
              <View
                key={`${k.t ?? k.time ?? i}`}
                style={[st.kRow, { borderTopColor: colors.line }, i > 0 && { borderTopWidth: 1 }]}
              >
                <Text style={{ color: colors.t1, fontSize: 13 * fontScale }}>
                  {k.time ?? fmtTime(k.t)}
                </Text>
                <Text
                  style={[
                    st.kNum,
                    { color: colors.t1, fontSize: 13 * fontScale },
                  ]}
                >
                  {k.close ?? k.open ?? '--'}
                </Text>
                <Text style={[st.kNum, { color: WEAK, fontSize: 13 * fontScale }]}>
                  {(k.volume ?? 0).toLocaleString('en-US')}
                </Text>
                <Text style={[st.kNum, { color: WEAK, fontSize: 13 * fontScale }]}>
                  {(k.unmatched ?? 0).toLocaleString('en-US')}
                </Text>
              </View>
            ))
          )}
        </FCard>

        {/* ---------------- 我的集合竞价委托 ---------------- */}
        <FCard>
          <View style={[st.cardHead, { borderBottomColor: colors.line }]}>
            <Text style={[st.cardTitle, { color: colors.t1, fontSize: 15 * fontScale }]}>
              我的竞价委托
            </Text>
            <Text style={{ color: WEAK, fontSize: 12 * fontScale }}>{orders.length} 笔</Text>
          </View>
          {orders.length === 0 ? (
            <View style={st.empty}>
              <Text style={{ color: colors.t3, fontSize: 13.5 * fontScale }}>
                暂无集合竞价委托
              </Text>
              <Text style={{ color: WEAK, fontSize: 12 * fontScale, marginTop: 4 }}>
                {logged ? '在交易页选择集合竞价时段下单后可见' : '登录后可查看竞价委托'}
              </Text>
            </View>
          ) : (
            orders.map((o, i) => {
              const isBuy = o.side === 'buy';
              const sideColor = isBuy ? up : down;
              const canCancel = o.status === 'pending' || o.status === 'submitted';
              return (
                <View
                  key={o.id}
                  style={[st.kRow, { borderTopColor: colors.line }, i > 0 && { borderTopWidth: 1 }]}
                >
                  <View style={st.oName}>
                    <Text style={{ color: colors.t1, fontSize: 13.5 * fontScale }}>
                      {o.name ?? o.code ?? '--'}
                    </Text>
                    <Text style={{ color: WEAK, fontSize: 11 * fontScale }}>
                      {o.code ?? ''} · {ORDER_STATUS_TEXT[o.status ?? ''] ?? o.status ?? ''}
                    </Text>
                  </View>
                  <Text style={[st.kNum, { color: sideColor, fontSize: 13 * fontScale }]}>
                    {isBuy ? '买入' : '卖出'} {o.price ?? '--'} × {o.qty ?? 0}
                  </Text>
                  {canCancel ? (
                    <ShiftPressable
                      onPress={() => handleCancel(o)}
                      style={[st.cancelBtn, { borderColor: colors.ac }]}
                    >
                      <Text style={{ color: colors.ac, fontSize: 11.5 * fontScale }}>撤单</Text>
                    </ShiftPressable>
                  ) : null}
                </View>
              );
            })
          )}
        </FCard>
      </ScrollView>

      {/**
       * ⚠️ **后端接入** —— 集合竞价下单弹层（`POST /trade/auction`）。
       */}
      <Sheet
        visible={orderVisible}
        onClose={() => setOrderVisible(false)}
        title={orderSide === 'buy' ? '竞价买入' : '竞价卖出'}
        subtitle={`${code} · ${auctionType === 'open' ? '开盘集合竞价' : '收盘集合竞价'}`}
      >
        <FieldLabel>委托价</FieldLabel>
        <AmountInput
          value={orderPrice}
          onChangeText={setOrderPrice}
          placeholder="请输入委托价格"
          marginTop={0}
        />

        <FieldLabel>委托数量</FieldLabel>
        <AmountInput
          value={orderQty}
          onChangeText={setOrderQty}
          placeholder="请输入委托数量"
          marginTop={0}
        />

        <SheetButton
          label={orderSubmitting ? '提交中…' : '提交竞价委托'}
          onPress={confirmPlaceOrder}
          disabled={orderSubmitting}
        />
      </Sheet>
    </View>
  );
}

/** 快照单元格 */
function SnapCell({
  label,
  value,
  color,
}: {
  label: string;
  value: string;
  color?: string;
}) {
  const { colors, fontScale } = useTheme();
  return (
    <View style={st.snapCell}>
      <Text style={{ color: WEAK, fontSize: 11.5 * fontScale }}>{label}</Text>
      <Text
        style={{
          color: color ?? colors.t1,
          fontSize: 17 * fontScale,
          fontWeight: '700',
          marginTop: 2,
        }}
      >
        {value}
      </Text>
    </View>
  );
}

/** 时间戳 → HH:mm */
function fmtTime(ts?: number): string {
  if (!ts) return '--';
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },

  /** 卡片头部 */
  cardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  cardTitle: { fontWeight: '600' },

  /** 快照 2×2 网格 */
  snapGrid: { flexDirection: 'row', flexWrap: 'wrap', padding: 14 },
  snapCell: { width: '50%', paddingVertical: 8 },

  /** K 线行 */
  kRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  kNum: { fontVariant: ['tabular-nums'], letterSpacing: 0.2 },

  /** 委托行 */
  oName: { flex: 1, minWidth: 0 },

  /** `.mini` 风格小按钮 */
  cancelBtn: {
    flexGrow: 0,
    flexShrink: 0,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
  },

  note: { paddingHorizontal: 14, paddingBottom: 12 },

  /** 观察标的选择 */
  watchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 14,
    paddingBottom: 14,
  },
  watchChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
  },

  /** ⚠️ **后端接入** —— 竞价买卖入口 */
  orderBtnRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 14,
    paddingBottom: 14,
  },
  orderBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 10,
  },

  empty: { alignItems: 'center', paddingVertical: 30 },
});
