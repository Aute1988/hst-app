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
import React, { useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { NavBar } from '../components/ui';
import { Chip, FieldLabel, AmountInput, Note, SegRow, FCard } from '../components/forms';
import { PrimaryButton } from '../components/hero';
import { NUM_TEXT_STYLE } from '../theme/tokens';
import {
  WALLET,
  WALLET_CUR,
  fxRate,
  type ExchangeCurrency,
} from '../data/funds';
import { fmtMoney } from '../utils/format';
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
   * ⚠️ 用户需求 2：货币兑换支持**兑换成 USDT**
   * —— 卖出方向不提供 USDT（只能从法币卖出），
   *   买入方向提供 USDT（可以兑换成 USDT）。
   */
  { label: 'USDT', value: 'USDT' },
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

  const [tab, setTab] = useState<Tab>('exchange');
  const [from, setFrom] = useState<ExchangeCurrency>('HKD');
  const [to, setTo] = useState<ExchangeCurrency>('USD');
  const [amount, setAmount] = useState('10000');

  const rate = fxRate(from, to);
  const amountNum = Number(amount) || 0;
  const receive = amountNum * rate;
  /** ⚠️ USDT 复用 USD 钱包（原型 `walCur()`） */
  const available = WALLET[WALLET_CUR(from)];

  /* ---------------------------------------------------------------- *
   * 货币兑换
   * ---------------------------------------------------------------- */
  if (tab === 'exchange') {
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
            {/* 原型 `<div class="fsh">卖出</div>` */}
            <FieldLabel>卖出</FieldLabel>
            <View style={st.chipRow}>
              {/**
               * ⚠️ 用户需求 2：卖出方向**不含 USDT**
               *   （USDT 是兑换的买入目标，不能再作为卖出源）。
               */}
              {CUR_OPTIONS.filter((o) => o.value !== 'USDT').map((o) => (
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
                marginBottom:10 承担（与 Deposit 页同样处理）。 */}
            <FieldLabel>买入</FieldLabel>
            <View style={st.chipRow}>
              {/* ⚠️ 用户需求 2：买入方向**包含 USDT** —— 可以兑换成 USDT */}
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
                ≈ {fmtMoney(receive)} {to}
              </Text>
              <Text
                style={[
                  st.exrSub,
                  { color: '#98A1B2', fontSize: 11 * fontScale },
                  NUM_TEXT_STYLE,
                ]}
              >
                参考汇率 1 {from} = {rate.toFixed(4)} {to} · 可用 {fmtMoney(available)} {from}
              </Text>
            </View>
          </FCard>

          {/* 原型 `<div class="fnote">参考汇率实时更新，实际以成交时汇率为准；兑换即时到账</div>`（独立页无 fnote） */}
          {!standalone && (
            <Note>参考汇率实时更新，实际以成交时汇率为准；兑换即时到账</Note>
          )}

          <PrimaryButton label="确认兑换" onPress={() => navigation.goBack()} />
        </ScrollView>
      </View>
    );
  }

  /* ---------------------------------------------------------------- *
   * 兑换记录 —— 原型无记录时显示 `<div class="empty">暂无记录</div>`
   * ---------------------------------------------------------------- */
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
        {/* 原型 `<div class="empty">暂无记录</div>` —— `.empty{ text-align:center; padding:44px 0 60px; color:#999; font-size:13.5px }` */}
        <Text style={[st.emptyText, { color: colors.t3, fontSize: 13.5 * fontScale }]}>
          暂无记录
        </Text>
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
});
