/**
 * 资金转换 —— 对应原型 `index.html` 的 `F.资金转换`（页面标题「资金转换」）
 *
 * 两个分段：
 *   1. 货币兑换 —— 卖出币种 → 金额 → 买入币种 → 参考汇率 / 预估到账
 *   2. 兑换记录 —— `.fcard` + `.frow` 列表（无记录时 `.empty` 暂无记录）
 *
 * ⚠️ 用户需求 7：**去掉「账户划转」** —— 整个功能与页面均移除，
 *    仅保留「货币兑换」和「兑换记录」。
 *
 * ⚠️ 原型还有一个**独立功能页** `F.货币兑换`（标题「货币兑换」）：
 *   它**没有** `.seg` 分段、**没有** `.fnote` 提示条 —— 只有一张卡 + 一个按钮。
 *   故本组件支持 `mode`：
 *   - `mode='exchange'`（默认）→ 独立「货币兑换」页（无 seg / 无 fnote）
 *   - `mode='convert'`           → 「资金转换」页（seg 两段 + fnote）
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, useFocusEffect, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { NavBar } from '../components/ui';
import { Chip, FieldLabel, AmountInput, Note, SegRow, FCard } from '../components/forms';
import { PrimaryButton } from '../components/hero';
import { NUM_TEXT_STYLE } from '../theme/tokens';
import {
  walletAvailable,
  type ExchangeCurrency,
} from '../data/funds';
import { fmtMoney, toMs } from '../utils/format';
import { useToast } from '../components/toast';
import { useRequireAccount } from '../hooks/useRequireAccount';
import { useRemoteFunds, useFundsVersion } from '../hooks/useRemoteData';
import { isAuditMode } from '../utils/audit';
import * as api from '../api';
import type { ApiExchange } from '../api/types';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Rt = RouteProp<RootStackParamList, 'Convert'>;

/**
 * ⚠️ 用户需求 7：**去掉「账户划转」** ⇒ 只剩「货币兑换 / 兑换记录」两段。
 */
type Tab = 'exchange' | 'records';

const CUR_OPTIONS: { label: string; value: ExchangeCurrency }[] = [
  { label: 'HKD', value: 'HKD' },
  { label: 'USD', value: 'USD' },
  { label: 'CNY', value: 'CNY' },
  /**
   * ⚠️ **2026-11-15 用户需求** —— 「资金兑换页面的 USDT 兑换选项删除」。
   *
   * ⇒ 兑换页**完全不含 USDT**（转入 / 转出都没有）。
   *   USDT 仍可在「资金存入」（链上充值）与「资金提取」中使用。
   */
];

/**
 * ⚠️ 用户需求 7：原型的 `seg('cvSeg',['货币兑换','账户划转','兑换记录'],...)`
 *    中间那档「账户划转」**已删除**。
 */
const SEG_OPTIONS = [
  { label: '货币兑换', value: 'exchange' as const },
  { label: '兑换记录', value: 'records' as const },
];

export function ConvertScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Rt>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale } = useTheme();

  /**
   * ⚠️ 独立「货币兑换」页（原型 `F.货币兑换`）—— **无** `.seg`、**无** `.fnote`。
   *   「资金转换」页（原型 `F.资金转换`）才有 seg 三段 + fnote。
   */
  const standalone = route.params?.mode === 'exchange';

  /**
   * ⚠️ **2026-11-15** —— 资金转换 / 货币兑换属资金类功能，**必须已开户**（页面级门禁）。
   */
  const allowed = useRequireAccount();

  const [tab, setTab] = useState<Tab>('exchange');
  const [from, setFrom] = useState<ExchangeCurrency>('HKD');
  const [to, setTo] = useState<ExchangeCurrency>('USD');
  const [amount, setAmount] = useState('10000');
  const { showToast } = useToast();

  /**
   * ⭐⭐⭐ **2026-12-02 P0 —— 聚焦时**刷新可用余额**。
   *
   * ## 为什么需要
   *
   * 本页显示「可用 XXX」（`walletAvailable(from)`）—— 那是 `WALLET` 里的
   * **后端权威值**，但 `WALLET` 只在 `useRemoteFunds()` 挂载 / 手动刷新时更新。
   *
   * ⇒ 用户在别的页面充值到账 / 卖出股票后进本页，
   *   「可用余额」**还是旧值** ⇒ 用户按旧值填金额 ⇒ **兑换被后端拒**。
   *
   * ## 压力
   *
   * 老后端 `/fund/wallet` 单次 ~95ms，20 并发无排队（2026-12-02 实测）
   * ⇒ 「聚焦时拉一次」完全安全。
   *
   * ⚠️ **不轮询** —— 老后端 50 客户端轮询时 avg 从 111ms 涨到 **713ms**
   *    （最慢 8.7 秒）⇒ 资金接口**绝不能轮询**。
   */
  const { refresh: refreshFunds } = useRemoteFunds();
  /**
   * ⚠️ **资金版本号** —— `WALLET` 是**可变对象**（原地改写，引用不变）
   *    ⇒ 不订阅版本号 ⇒ 后端资金到达后**组件不会重渲染**
   *    ⇒ 「可用 XXX」会停留在旧值。
   */
  const fundsVersion = useFundsVersion();
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      /**
       * ⚠️ 首次聚焦跳过 —— 挂载时 `useRemoteFunds()` 已经在拉了。
       */
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      void refreshFunds().catch(() => undefined);
    }, [refreshFunds]),
  );

  /**
   * ⚠️ **后端接入** —— 实时汇率（`POST /fund/fx/convert`）。
   *
   * 后端返回 `{from,to,amount,converted,rate,rateTime,stale}`，
   * `rate` 方向 = 1 单位 `from` 等值多少 `to`（与原型 `fxRate()` 口径一致）。
   *
   * 后端不可用时回退到静态汇率表（离线兜底）。
   */
  const [remoteRate, setRemoteRate] = useState<number | null>(null);
  /** ⚠️ 兑换中（防重复提交） */
  const [submitting, setSubmitting] = useState(false);

  /**
   * ⚠️ **后端接入** —— 批量汇率（`POST /fund/fx/convert-batch`）。
   *
   * 页面首次进入时**一次性**取回所有币种对的汇率，
   * 之后用户切换「卖出 / 买入」币种**无需再等网络**（直接查表）。
   *
   * ⚠️ 单笔仍走 `convertFx`（`POST /fund/fx/convert`）—— 批量表只作缓存加速，
   *    且后端批量接口在金额为 0 时可能返回 `converted: 0`，故用 `rate` 字段。
   */
  const [rateMap, setRateMap] = useState<Record<string, number>>({});
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    /** 所有「卖出币种 → 买入币种」的组合（不含同币种） */
    const pairs: { from: ExchangeCurrency; to: ExchangeCurrency }[] = [];
    CUR_OPTIONS.forEach((f) => {
      CUR_OPTIONS.forEach((t) => {
        if (f.value !== t.value) pairs.push({ from: f.value, to: t.value });
      });
    });
    api.fund
      .convertFxBatch(
        pairs.map((p) => ({ amount: 1, from: p.from, to: p.to })),
      )
      .then(
        (r) => {
          if (!alive) return;
          const list = r?.list ?? [];
          if (!list.length) return;
          const map: Record<string, number> = {};
          list.forEach((c) => {
            if (c?.from && c?.to && c.rate > 0) map[`${c.from}->${c.to}`] = c.rate;
          });
          setRateMap(map);
        },
        () => {},
      );
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    const amt = Number(amount) || 0;
    if (amt <= 0) return;
    api.fund
      .convertFx({ amount: amt, from, to })
      .then(
        (r) => {
          if (!alive) return;
          if (r?.rate > 0) setRemoteRate(r.rate);
        },
        () => {},
      );
    return () => {
      alive = false;
    };
  }, [from, to, amount]);

  /**
   * ⭐⭐ **2026-11-18** —— 汇率**只用后端值**，不再回退占位汇率。
   *
   * ## 为什么必须改
   *
   * 原来 `remoteRate ?? rateMap[…] ?? fxRate(from, to)` —— 最后那个 `fxRate()`
   * 用的是**写死的占位汇率**（`USD:7.78 / CNY:1.08 / USDT:7.77`）。
   *
   * ⇒ 后端汇率接口挂掉时，页面显示的**兑换比例是假的**
   *   ⇒ 用户按这个比例填金额、提交兑换 ⇒ **实际到手金额与预期差一大截**
   *   ⇒ 这是**资金**问题，比显示假资产更严重。
   *
   * ## 现在的做法
   *
   * 三级来源（`remoteRate` 单笔试算 → `rateMap` 批量表 → `null`）
   * 全都拿不到 ⇒ `rate = null` ⇒ 页面显示「汇率暂不可用」，
   * **禁用提交按钮**，不显示任何假比例。
   */
  const rate: number | null =
    remoteRate ?? rateMap[`${from}->${to}`] ?? null;
  const amountNum = Number(amount) || 0;
  const receive = rate === null ? 0 : amountNum * rate;
  /** ⚠️ 汇率不可用 ⇒ 不能提交兑换 */
  const rateUnavailable = rate === null || rate <= 0;
  /** ⚠️ 后端给的是**独立的 USDT 钱包** ⇒ 不能读 `WALLET.USD` */
  const available = useMemo(
    () => walletAvailable(from),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [from, fundsVersion],
  );

  /**
   * ⚠️ **后端接入** —— 兑换记录（`GET /fund/exchanges`）。
   *
   * 后端返回空数组时保留「暂无记录」文案。
   */
  const [exchanges, setExchanges] = useState<ApiExchange[]>([]);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.fund
      .fetchExchanges()
      .then(
        (r) => {
          if (alive) setExchanges(r?.items ?? []);
        },
        () => {},
      );
    return () => {
      alive = false;
    };
  }, []);

  /**
   * ⚠️ **后端接入** —— 提交兑换（`POST /fund/exchanges`）。
   *
   * ⚠️ 后端真实口径是 `POST /fund/exchanges`（货币兑换），
   *    `POST /fund/fx/convert` 只是**试算**（不落单）。
   */
  const doExchange = async () => {
    if (amountNum <= 0) {
      showToast('请输入兑换金额');
      return;
    }
    /**
     * ⭐⭐ **2026-11-18** —— 汇率不可用 ⇒ **拒绝提交**。
     *
     * 之前页面会用**占位汇率**算出「≈ 到手金额」⇒ 用户看到假数字就提交
     * ⇒ 实际到手与预期差一大截 ⇒ **资金纠纷**。
     */
    if (rateUnavailable) {
      showToast('汇率暂不可用，请稍后重试');
      return;
    }
    setSubmitting(true);
    try {
      await api.fund.submitExchange({ from, to, amount: amountNum });
      showToast('兑换成功');
      setAmount('');
      /** 刷新兑换记录 */
      const r = await api.fund.fetchExchanges().catch(() => null);
      if (r) setExchanges(r.items ?? []);
    } catch (e) {
      const msg = e instanceof api.ApiError ? e.message : '兑换失败，请稍后重试';
      showToast(msg);
    } finally {
      setSubmitting(false);
    }
  };

  /* ---------------------------------------------------------------- *
   * 货币兑换
   * ---------------------------------------------------------------- */
  if (tab === 'exchange') {
    /**
     * ⚠️ **2026-11-15** —— 未开户 / 未登录时**不渲染兑换页内容**。
     */
    if (!allowed) {
      return (
        <View style={[st.root, { backgroundColor: colors.bg }]}>
          <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
            <NavBar
              title={standalone ? '货币兑换' : '资金转换'}
              onBack={() => navigation.goBack()}
            />
          </View>
        </View>
      );
    }
    return (
      <View style={[st.root, { backgroundColor: colors.bg }]}>
        <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
          <NavBar
            title={standalone ? '货币兑换' : '资金转换'}
            onBack={() => navigation.goBack()}
          />
        </View>

        {/* 原型 `<div class="seg" id="cvSeg"></div>` —— 位于 `.fbody` 内（独立页无 seg） */}
        <ScrollView
          style={st.scroll}
          contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {!standalone && (
            <SegRow
              options={SEG_OPTIONS}
              value={tab}
              onChange={setTab}
            />
          )}
          <FCard padded>
            {/* 原型 `<div class="fsh">卖出</div>`
                ⚠️ **2026-11-14 内测反馈 #3**：货币兑换**不该用「买入/卖出」**
                （那是股票交易的措辞，货币兑换没有买卖行为）
                ⇒ 改为「转出 / 转入」。 */}
            <FieldLabel>转出</FieldLabel>
            <View style={st.chipRow}>
              {CUR_OPTIONS.map((o) => (
                <Chip
                  key={o.value}
                  label={o.label}
                  active={o.value === from}
                  onPress={() => setFrom(o.value)}
                />
              ))}
            </View>
            {/* 原型 `<div class="amt"><input id="exA" class="num" value="10000"></div>` */}
            <AmountInput value={amount} onChangeText={setAmount} />

            {/* 原型 `<div class="fsh" style="margin-top:8px">买入</div>`
                ⚠️ CSS 外边距合并：前一个兄弟 `.amt` 的 `margin-bottom:10px`
                与本元素 `margin-top:8px` **合并**为 max(10,8)=10px。
                RN 不合并 → 这里 marginTop 传 0，由 AmountInput 的
                marginBottom:10 承担（与 Deposit 页同样处理）。

                ⚠️ **2026-11-14 内测反馈 #3**：「买入」→「转入」。 */}
            <FieldLabel>转入</FieldLabel>
            <View style={st.chipRow}>
              {CUR_OPTIONS.map((o) => (
                <Chip
                  key={o.value}
                  label={o.label}
                  active={o.value === to}
                  onPress={() => setTo(o.value)}
                />
              ))}
            </View>

            {/* 原型 `<div class="exr num" id="exR">≈ 1,285.35 USD
                <small>参考汇率 1 HKD = 0.1285 USD · 可用 25,000.00 HKD</small></div>`
                ⚠️ `.num` 的 `letter-spacing:.2px` 会被 `small` **继承** → 两段都要带。 */}
            <View style={st.exr}>
              <Text
                style={[
                  st.exrMain,
                  { color: colors.t1, fontSize: 20 * fontScale },
                  NUM_TEXT_STYLE,
                ]}
              >
                {/**
                 * ⭐⭐ **2026-11-18** —— 汇率不可用 ⇒ 显示「--」+ 明确提示，
                 *    不显示用占位汇率算出的**假到手金额**。
                 */}
                {rateUnavailable ? `-- ${to}` : `≈ ${fmtMoney(receive)} ${to}`}
              </Text>
              <Text
                style={[
                  st.exrSub,
                  { color: rateUnavailable ? '#E8A33A' : '#98A1B2', fontSize: 11 * fontScale },
                  NUM_TEXT_STYLE,
                ]}
              >
                {rateUnavailable
                  ? `汇率暂不可用，请稍后重试 · 可用 ${fmtMoney(available)} ${from}`
                  : `参考汇率 1 ${from} = ${rate.toFixed(4)} ${to} · 可用 ${fmtMoney(available)} ${from}`}
              </Text>
            </View>
          </FCard>

          {/* 原型 `<div class="fnote">参考汇率实时更新，实际以成交时汇率为准；兑换即时到账</div>`（独立页无 fnote） */}
          {!standalone && (
            <Note>参考汇率实时更新，实际以成交时汇率为准；兑换即时到账</Note>
          )}

          <PrimaryButton
            label={submitting ? '兑换中…' : '确认兑换'}
            onPress={doExchange}
            /**
             * ⭐⭐ **2026-11-18** —— 汇率不可用 ⇒ **禁用提交**。
             *    否则用户会按**假比例**提交兑换 ⇒ 到手金额与预期差一大截。
             */
            disabled={submitting || amountNum <= 0 || rateUnavailable}
          />
        </ScrollView>
      </View>
    );
  }

  /* ---------------------------------------------------------------- *
   * 兑换记录 —— 原型无记录时显示 `<div class="empty">暂无记录</div>`
   * ---------------------------------------------------------------- */
  if (!allowed) {
    return (
      <View style={[st.root, { backgroundColor: colors.bg }]}>
        <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
          <NavBar title="资金转换" onBack={() => navigation.goBack()} />
        </View>
      </View>
    );
  }
  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title="资金转换" onBack={() => navigation.goBack()} />
      </View>

        <ScrollView
          style={st.scroll}
          contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
          showsVerticalScrollIndicator={false}
        >
          <SegRow options={SEG_OPTIONS} value={tab} onChange={setTab} />
          {/**
           * ⚠️ **后端接入** —— 有兑换记录时展示（`GET /fund/exchanges`）。
           * 无记录时保持原型 `<div class="empty">暂无记录</div>`。
           */}
          {exchanges.length === 0 ? (
            /* 原型 `<div class="empty">暂无记录</div>` —— `.empty{ text-align:center; padding:44px 0 60px; color:#999; font-size:13.5px }` */
            <Text style={[st.emptyText, { color: colors.t3, fontSize: 13.5 * fontScale }]}>
              暂无记录
            </Text>
          ) : (
            <View style={[st.recCard, { backgroundColor: colors.card }]}>
              {exchanges.map((x, idx) => (
                <View
                  key={x.id}
                  style={[
                    st.recRow,
                    {
                      borderTopColor: colors.isDark ? colors.line : 'rgba(120,135,165,0.1)',
                      borderTopWidth: idx === 0 ? 0 : 1,
                    },
                  ]}
                >
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[st.recTitle, { color: colors.t1, fontSize: 14 * fontScale }]}>
                      {x.fromAmount} {x.from} → {x.toAmount} {x.to}
                    </Text>
                    <Text style={[st.recSub, { color: '#98A1B2', fontSize: 11 * fontScale }]}>
                      汇率 {x.rate} · 手续费 {x.fee} · {x.status}
                    </Text>
                  </View>
                  <Text style={[st.recTime, { color: colors.t3, fontSize: 11 * fontScale }]}>
                    {/**
                     * ⚠️ **2026-11-14 P1-6 修复** —— 必须先过 `toMs()`。
                     *
                     * 后端 `GET /fund/exchanges` 的 `createdAt` 是**秒级**时间戳
                     *   （或后端缺陷值 `2026000`）⇒ 直接 `new Date(x.createdAt)`
                     *   会显示 **1970/01/01**。
                     * ⇒ 现在归一；无效值显示 `--`。
                     */}
                    {(() => {
                      const ms = toMs(x.createdAt);
                      return ms > 0 ? new Date(ms).toLocaleDateString() : '--';
                    })()}
                  </Text>
                </View>
              ))}
            </View>
          )}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
  /** 原型 `.opts { display:flex; gap:8px }` */
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  /** 原型 `<div class="fsh" style="margin-top:12px">…</div>` */
  section12: { marginTop: 12 },
  /** 原型 `.exr{ margin-top:14px; font-size:20px; font-weight:700 }` */
  exr: { marginTop: 14 },
  exrMain: { fontWeight: '700' },
  /** 原型 `.exr small{ display:block; font-size:11px; color:#98A1B2; font-weight:400; margin-top:4px }` */
  exrSub: { marginTop: 4 },
  /** 原型 `.empty{ text-align:center; padding:44px 0 60px; color:#999; font-size:13.5px }` */
  emptyText: { textAlign: 'center', paddingTop: 44, paddingBottom: 60 },
  /** 原型 `.fcard{ margin:10px 12px 0; border-radius:14px; overflow:hidden }` */
  recCard: { marginHorizontal: 12, marginTop: 10, borderRadius: 14, overflow: 'hidden' },
  /** 原型 `.frow{ display:flex; align-items:center; gap:10px; padding:12px 14px; border-top:1px solid rgba(120,135,165,.1) }` */
  recRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  recTitle: { fontWeight: '500' },
  recSub: { marginTop: 2 },
  recTime: {},
});
