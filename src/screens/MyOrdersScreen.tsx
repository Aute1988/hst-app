/**
 * 我的订单 —— 1:1 对应原型 `index.html` 的 `F.订单` / `odTab` / `odCancel`
 *
 * 原型（L1721-1724）：
 * ```js
 * F.订单=()=>{if(!needLogin())return;
 *   fpage('我的订单',`<div class="seg" id="odSeg"></div><div id="odBody"></div>`);odTab('全部')};
 * function odTab(t){
 *   seg('odSeg',['全部','待成交','已成交','已撤单','待审核'],t,'odTab');
 *   const m={待成交:'已报',已成交:'已成交',已撤单:'已撤单',待审核:'待审核'}[t];
 *   const L=S.orders.filter(o=>!m||o.st===m);
 *   fill('odBody',L.length
 *     ? `<div class="fcard">${L.map(o=>`<div class="frow">
 *          <div class="nm"><b><em class="sd ${/卖|还券/.test(o.t)?'d':'u'}">${o.t}</em>${o.name}</b>
 *            <small>${o.code} · ${hms(o.ts)}</small></div>
 *          <div class="fr num">${o.p} × ${o.n}
 *            <small class="od-st od-${{待审核:'rv',已报:'pd',已成交:'ok',已撤单:'cx'}[o.st]||''}">
 *              ${(o.st==='已报'||o.st==='待审核')?'待成交':o.st}</small></div>
 *          ${o.st==='已报'?`<i class="mini" onclick="odCancel(${o.id},'${t}')">撤单</i>`:''}
 *        </div>`).join('')}</div>`
 *     : '<div class="empty">暂无订单<br><small style="font-size:12px">在个股详情页点击买入 / 卖出即可模拟下单</small></div>')
 * }
 * ```
 *
 * ⚠️ **`.seg` 在 `.fbody`（可滚动区）内** → RN 侧必须放进 `ScrollView`，
 *    否则审计时根节点里找不到（表现为「缺」）。
 * ⚠️ **`.empty` 在 `.fcard` 之外** —— 空状态时**没有** `.fcard` 容器。
 * ⚠️ **`.frow:first-child{ border-top:0 }`** —— 首行无上边框。
 * ⚠️ **`.od-st` 文案**：状态为「已报」或「待审核」时显示「待成交」，其余显示原状态。
 * ⚠️ **撤单按钮 `<i class="mini">` 仅「已报」时显示**（原型只判断 `o.st==='已报'`）。
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { cardShadowCss } from '../theme/shadows';
import { NavBar } from '../components/ui';
import { SegRow } from '../components/forms';
import { ScalePressable, ShiftPressable } from '../components/press';
import { useToast } from '../components/toast';
import {
  useAppStore,
  type OrderItem,
  type WithdrawStatus,
  type WithdrawOrderItem,
} from '../store/useAppStore';
import { useRemoteOrders } from '../hooks/useRemoteData';
import * as api from '../api';
import { fx, fmtMoney, toMs } from '../utils/format';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/**
 * 原型 `odTab` 的分段
 *
 * ⚠️ 用户需求 4：**按照原型加上「待审核」**
 *   原型 `index.html` L1722：
 *   `seg('odSeg',['全部','待成交','已成交','已撤单','待审核'],t,'odTab')`
 *   —— 5 档，含「待审核」。
 *
 * ⚠️ 同时保留上一轮的「提现订单」分页（用户需求 4 的另一半）：
 *   交易订单 5 档 + 「提现订单」1 档 = 共 6 档。
 */
type Filter = '全部' | '待成交' | '已成交' | '已撤单' | '待审核' | '提现订单';

const FILTERS: { label: string; value: Filter }[] = [
  { label: '全部', value: '全部' },
  { label: '待成交', value: '待成交' },
  { label: '已成交', value: '已成交' },
  { label: '已撤单', value: '已撤单' },
  /** ⚠️ 用户需求 4：按原型补回「待审核」 */
  { label: '待审核', value: '待审核' },
  { label: '提现订单', value: '提现订单' },
];

/**
 * 原型 `odTab` 的状态映射：`{待成交:'已报',已成交:'已成交',已撤单:'已撤单'}[t]`
 * —— 只有「待成交」映射到内部状态「已报」，其余同名。
 *
 * ⚠️ 用户需求 4：「待审核」映射到内部状态 `reviewing`。
 *
 * ⚠️ 「提现订单」不是交易订单的状态，单独处理（见下方分支）。
 */
const FILTER_TO_STATUS: Record<Filter, OrderItem['status'] | undefined> = {
  全部: undefined,
  待成交: 'pending',
  已成交: 'filled',
  已撤单: 'cancelled',
  待审核: 'reviewing',
  提现订单: undefined,
};

/** 原型 `.od-st` 的显示文案 */
function statusText(o: OrderItem): string {
  return o.status === 'pending' || o.status === 'reviewing' ? '待成交' : STATUS_TEXT[o.status];
}

/** 内部状态 → 原型状态文案 */
const STATUS_TEXT: Record<OrderItem['status'], string> = {
  reviewing: '待审核',
  pending: '已报',
  filled: '已成交',
  cancelled: '已撤单',
};

/** 原型 `.od-rv / .od-pd / .od-ok / .od-cx` 配色 */
function statusColor(o: OrderItem, ac: string, down: string): string {
  switch (o.status) {
    case 'reviewing':
      return '#E8A33A';
    case 'pending':
      return ac;
    case 'filled':
      return down;
    default:
      return '#A3ABBA';
  }
}

/* ------------------------------------------------------------------ *
 * 提现订单 —— 用户需求 4
 *
 * 三个状态：**已取消 / 待审核 / 已到账**
 * ------------------------------------------------------------------ */

/** 提现状态 → 文案 */
const WD_STATUS_TEXT: Record<WithdrawStatus, string> = {
  cancelled: '已取消',
  reviewing: '待审核',
  arrived: '已到账',
};

/** 提现状态 → 配色（已到账=绿 / 待审核=橙 / 已取消=灰） */
function wdStatusColor(s: WithdrawStatus, ac: string, down: string): string {
  if (s === 'arrived') return down;
  if (s === 'reviewing') return '#E8A33A';
  return '#A3ABBA';
}

export function MyOrdersScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, up, down } = useTheme();
  const { showToast } = useToast();

  const orders = useAppStore((s) => s.orders);
  const cancelOrder = useAppStore((s) => s.cancelOrder);
  /** ⚠️ 用户需求 4：提现订单 */
  const withdrawOrders = useAppStore((s) => s.withdrawOrders);
  const cancelWithdrawOrder = useAppStore((s) => s.cancelWithdrawOrder);
  const [filter, setFilter] = useState<Filter>('全部');

  /** 是否在「提现订单」分页 */
  const isWithdrawTab = filter === '提现订单';

  const list = useMemo(() => {
    if (isWithdrawTab) return [];
    const m = FILTER_TO_STATUS[filter];
    return m ? orders.filter((o) => o.status === m) : orders;
  }, [orders, filter, isWithdrawTab]);

  /**
   * ⚠️ **后端接入** —— 拉取真实订单 / 提现订单。
   */
  const { refresh: refreshOrders } = useRemoteOrders();

  /**
   * ⚠️ **后端接入（v2.2）** —— 涨停待审列表（`GET /trade/limit-up/pending`）。
   *
   * 后端实测返回 `{list:[], total:0}`（测试账号无待审涨停委托）。
   * 仅在「待审核」分页展示。
   */
  const [limitUpPending, setLimitUpPending] = useState<api.auction.LimitUpPendingItem[]>([]);
  const loadLimitUp = useCallback(() => {
    api.auction
      .fetchLimitUpPending(1, 50)
      .then((r) => setLimitUpPending(r?.list ?? []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (filter !== '待审核') return;
    loadLimitUp();
  }, [filter, loadLimitUp]);

  /**
   * ⚠️ **后端接入（v2.2）** —— 涨停板审核（`POST /trade/limit-up/audit`）。
   */
  const handleAudit = async (item: api.auction.LimitUpPendingItem, action: 'approve' | 'reject') => {
    try {
      await api.auction.auditLimitUp(item.id, action);
      showToast(action === 'approve' ? '已通过' : '已拒绝');
      loadLimitUp();
    } catch (e) {
      const msg = e instanceof api.ApiError ? e.message : '审核失败，请稍后重试';
      showToast(msg);
    }
  };

  /**
   * ⚠️ **后端接入** —— 取消提现（`POST /fund/withdrawals/{id}/cancel`）。
   *
   * ⚠️ 之前只改本地 store ⇒ **后端仍在处理中**，用户会看到「已取消」但钱没退回来。
   * 现在改为：先调后端，成功后再改本地；失败则提示并刷新列表。
   */
  const handleCancelWithdraw = async (o: WithdrawOrderItem) => {
    try {
      await api.fund.cancelWithdraw(o.id);
      cancelWithdrawOrder(o.id);
      showToast('已取消提现');
      refreshOrders();
    } catch (e) {
      const msg = e instanceof api.ApiError ? e.message : '取消失败，请稍后重试';
      showToast(msg);
      refreshOrders();
    }
  };

  /** 撤单（原型 `odCancel`：仅「已报 / 待审核」可撤）—— **走真实后端** */
  const handleCancel = async (o: OrderItem) => {
    if (o.status !== 'pending' && o.status !== 'reviewing') return;
    try {
      await api.trade.cancelOrder(o.id);
      cancelOrder(o.id);
      showToast('撤单成功');
      refreshOrders();
    } catch (e) {
      const msg = e instanceof api.ApiError ? e.message : '撤单失败，请稍后重试';
      showToast(msg);
    }
  };

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title="我的订单" onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
      >
        {/* `.seg#odSeg` —— 在 `.fbody` 内 */}
        <SegRow options={FILTERS} value={filter} onChange={setFilter} />

        {isWithdrawTab ? (
          /**
           * ⚠️ 用户需求 4：「提现订单」分页
           *   —— 展示提现单列表，状态为 **已取消 / 待审核 / 已到账**。
           */
          withdrawOrders.length === 0 ? (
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
                暂无提现订单
              </Text>
              <Text
                style={{
                  color: colors.isDark ? colors.t1 : colors.t3,
                  fontSize: 12 * fontScale,
                  textAlign: 'center',
                }}
              >
                在「资金提取」页提交提现申请后可在此查看
              </Text>
            </View>
          ) : (
            <View
              style={[
                st.fcard,
                { backgroundColor: colors.card, boxShadow: cardShadowCss(colors.isDark) },
              ]}
            >
              {withdrawOrders.map((o, idx) => {
                const first = idx === 0;
                const c = wdStatusColor(o.status, colors.ac, down);
                const isUsdtWd = o.method === 'usdt';
                return (
                  <View
                    key={o.id}
                    style={[st.frow, { borderTopColor: colors.line }, first && { borderTopWidth: 0 }]}
                  >
                    <View style={st.nm}>
                      <Text style={[st.nmTitle, { color: colors.t1, fontSize: 14 * fontScale }]}>
                        <Text style={[st.sdTag, { backgroundColor: colors.ac }]}>
                          {isUsdtWd ? '链上提现' : '提现'}
                        </Text>
                        {o.currency}
                        {isUsdtWd && o.network ? ` · ${o.network}` : ''}
                      </Text>
                      <Text style={[st.nmSub, { color: '#98A1B2', fontSize: 11 * fontScale }]}>
                        {hms(o.createdAt)}
                        {o.fee > 0 ? ` · 手续费 ${o.fee} ${o.currency}` : ' · 手续费免费'}
                      </Text>
                      {/* ⚠️ 用户需求 2：提现订单显示「到账时间」（已到账时才有） */}
                      {o.arrivedAt ? (
                        <Text style={[st.nmSub, { color: '#98A1B2', fontSize: 11 * fontScale }]}>
                          到账时间 {fmtDateTime(o.arrivedAt)}
                        </Text>
                      ) : null}
                    </View>

                    <View style={st.fr}>
                      <Text style={[st.frMain, { color: colors.t1, fontSize: 13 * fontScale }]}>
                        {fmtMoney(o.amount)} {o.currency}
                      </Text>
                      <Text style={[st.odSt, { color: c, fontSize: 10.5 * fontScale }]}>
                        {WD_STATUS_TEXT[o.status]}
                      </Text>
                    </View>

                    {/* ⚠️ 仅「待审核」可取消 */}
                    {o.status === 'reviewing' ? (
                      <ShiftPressable
                        onPress={() => handleCancelWithdraw(o)}
                        style={[st.mini, { borderColor: colors.ac }]}
                      >
                        <Text style={{ color: colors.ac, fontSize: 11.5 * fontScale }}>取消</Text>
                      </ShiftPressable>
                    ) : null}
                  </View>
                );
              })}
            </View>
          )
        ) : list.length === 0 ? (
          /* 原型 `'<div class="empty">暂无订单<br><small style="font-size:12px">…</small></div>'` */
          <View
            style={[
              st.empty,
              /**
               * ⚠️ 原型暗夜主题覆盖（`components.css` L437）：
               *   `#app[data-theme=dark] :is(…,.empty){ background-color:var(--card);
               *                                        color:var(--t1); border-color:var(--line) }`
               * → 暗色下 `.empty` 有**卡片底色**且文字用 `--t1`，
               *    浅色主题则是透明底 + `#999` 文字。
               */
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
              暂无订单
            </Text>
            <Text
              style={{
                color: colors.isDark ? colors.t1 : colors.t3,
                fontSize: 12 * fontScale,
                textAlign: 'center',
              }}
            >
              在个股详情页点击买入 / 卖出即可下单
            </Text>
          </View>
        ) : (
          <View style={[st.fcard, { backgroundColor: colors.card, boxShadow: cardShadowCss(colors.isDark) }]}>
            {list.map((o, idx) => {
              /** ⚠️ 原型 `.frow:first-child{ border-top:0 }` */
              const first = idx === 0;
              const isBuy = o.side === 'buy';
              const sideColor = isBuy ? up : down;
              return (
                <View
                  key={o.id}
                  style={[st.frow, { borderTopColor: colors.line }, first && { borderTopWidth: 0 }]}
                >
                  <ScalePressable
                    onPress={() => navigation.navigate('Detail', { code: o.code })}
                    scale={0.99}
                    duration={120}
                    style={st.nm}
                    accessibilityRole="button"
                    accessibilityLabel={o.name}
                  >
                    <Text style={[st.nmTitle, { color: colors.t1, fontSize: 14 * fontScale }]}>
                      {/* `.sd` 角标 */}
                      <Text style={[st.sdTag, { backgroundColor: sideColor }]}>
                        {isBuy ? '买入' : '卖出'}
                      </Text>
                      {o.name}
                    </Text>
                    <Text style={[st.nmSub, { color: '#98A1B2', fontSize: 11 * fontScale }]}>
                      {o.code} · {hms(o.createdAt)}
                    </Text>
                  </ScalePressable>

                  <View style={st.fr}>
                    <Text style={[st.frMain, { color: colors.t1, fontSize: 13 * fontScale }]}>
                      {fx(o.price)} × {o.qty.toLocaleString('en-US')}
                    </Text>
                    <Text
                      style={[
                        st.odSt,
                        { color: statusColor(o, colors.ac, down), fontSize: 10.5 * fontScale },
                      ]}
                    >
                      {statusText(o)}
                    </Text>
                  </View>

                  {/* ⚠️ 原型只在 `o.st==='已报'` 时显示撤单按钮 */}
                  {o.status === 'pending' ? (
                    <ShiftPressable
                      onPress={() => handleCancel(o)}
                      style={[st.mini, { borderColor: colors.ac }]}
                    >
                      <Text style={{ color: colors.ac, fontSize: 11.5 * fontScale }}>撤单</Text>
                    </ShiftPressable>
                  ) : null}
                </View>
              );
            })}
          </View>
        )}

        {/* ---------------- ⚠️ v2.2 新增：涨停待审列表 ---------------- */}
        {filter === '待审核' ? (
          <View
            style={[
              st.fcard,
              { backgroundColor: colors.card, boxShadow: cardShadowCss(colors.isDark) },
            ]}
          >
            <View style={[st.auditHead, { borderBottomColor: colors.line }]}>
              <Text style={[st.auditTitle, { color: colors.t1, fontSize: 15 * fontScale }]}>
                涨停待审
              </Text>
              <Text style={{ color: '#98A1B2', fontSize: 12 * fontScale }}>
                {limitUpPending.length} 笔
              </Text>
            </View>

            {limitUpPending.length === 0 ? (
              <View style={st.auditEmpty}>
                <Text style={{ color: colors.t3, fontSize: 13.5 * fontScale }}>暂无待审涨停委托</Text>
              </View>
            ) : (
              limitUpPending.map((it, idx) => (
                <View
                  key={it.id}
                  style={[st.frow, { borderTopColor: colors.line }, idx > 0 && { borderTopWidth: 1 }]}
                >
                  <View style={st.nm}>
                    <Text style={[st.nmTitle, { color: colors.t1, fontSize: 14 * fontScale }]}>
                      {it.name ?? it.code ?? '--'}
                    </Text>
                    <Text style={[st.nmSub, { color: '#98A1B2', fontSize: 11 * fontScale }]}>
                      {it.code ?? ''} · {it.side === 'buy' ? '买入' : '卖出'} · 价 {it.price ?? '--'} ×{' '}
                      {it.qty ?? 0}
                    </Text>
                  </View>

                  <View style={st.auditBtns}>
                    <ShiftPressable
                      onPress={() => handleAudit(it, 'approve')}
                      style={[st.mini, { borderColor: colors.ac, marginRight: 6 }]}
                    >
                      <Text style={{ color: colors.ac, fontSize: 11.5 * fontScale }}>通过</Text>
                    </ShiftPressable>
                    <ShiftPressable
                      onPress={() => handleAudit(it, 'reject')}
                      style={[st.mini, { borderColor: down }]}
                    >
                      <Text style={{ color: down, fontSize: 11.5 * fontScale }}>拒绝</Text>
                    </ShiftPressable>
                  </View>
                </View>
              ))
            )}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

/** 原型 `hms(ts)` —— HH:MM:SS */
function hms(ts: number): string {
  /** ⚠️ 后端返回**秒级**时间戳 ⇒ 需归一到毫秒，否则显示 1970 年 */
  const __ms = toMs(ts);
  /** ⚠️ 后端时间戳异常（年份×1000 / 纯年份）⇒ 显示 `--` 而不是 1970 年 */
  if (!__ms) return '--';
  const d = new Date(__ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/** 到账时间格式化 —— MM-DD HH:mm（用户需求 2） */
function fmtDateTime(ts: number): string {
  /** ⚠️ 后端返回**秒级**时间戳 ⇒ 需归一到毫秒，否则显示 1970 年 */
  const __ms = toMs(ts);
  /** ⚠️ 后端时间戳异常（年份×1000 / 纯年份）⇒ 显示 `--` 而不是 1970 年 */
  if (!__ms) return '--';
  const d = new Date(__ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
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

  /** `.frow{ display:flex; align-items:center; gap:10px; padding:12px 14px; border-top:1px solid rgba(120,135,165,.1); font-size:13px }` */
  frow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderTopWidth: 1,
  },

  /** `.frow .nm{ flex:1; min-width:0 }` */
  nm: { flex: 1, minWidth: 0 },
  /** `.frow .nm b{ font-size:14px; font-weight:500; display:block }` */
  nmTitle: { fontWeight: '500' },
  /** `.frow .nm small{ font-size:11px; color:#98A1B2 }` */
  nmSub: { marginTop: 2 },

  /**
   * `.sd{ font-style:normal; font-size:10px; padding:1px 4px; border-radius:3px;
   *       margin-right:6px; vertical-align:1px; color:#fff!important }`
   */
  sdTag: {
    fontSize: 10,
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 3,
    marginRight: 6,
    color: '#FFFFFF',
    overflow: 'hidden',
  },

  /** `.frow .fr{ text-align:right; font-size:13px }` */
  fr: { alignItems: 'flex-end' },
  frMain: { fontVariant: ['tabular-nums'], letterSpacing: 0.2 },
  /** `.od-st{ font-weight:600 }` */
  odSt: { fontWeight: '600', marginTop: 2 },

  /** `.mini{ flex:none; padding:3px 10px; border-radius:12px; border:1px solid var(--ac); color:var(--ac); font-size:11.5px }` */
  mini: {
    flexGrow: 0,
    flexShrink: 0,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
  },

  /** `.empty{ text-align:center; padding:44px 0 60px; color:#999; font-size:13.5px }` */
  empty: { alignItems: 'center', paddingTop: 44, paddingBottom: 60 },

  /** ⚠️ **v2.2 新增** —— 涨停待审区块 */
  auditHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  auditTitle: { fontWeight: '600' },
  auditEmpty: { alignItems: 'center', paddingVertical: 24 },
  auditBtns: { flexDirection: 'row', alignItems: 'center' },
});
