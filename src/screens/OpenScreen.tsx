import React, { useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { FONT_SIZE } from '../theme/tokens';
import { Block, SectionHeader, NavBar } from '../components/ui';
import { useAppStore } from '../store/useAppStore';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const CURRENCIES = ['CNY', 'HKD', 'USD'] as const;
type Cur = (typeof CURRENCIES)[number];

/** 演示资金数据 */
const BALANCE: Record<Cur, { cash: number; marketValue: number; profit: number; today: number }> = {
  CNY: { cash: 3885000.0, marketValue: 227200.0, profit: 45920.0, today: 12840.5 },
  HKD: { cash: 1248600.0, marketValue: 683400.0, profit: -18420.3, today: 9260.4 },
  USD: { cash: 486200.0, marketValue: 214800.0, profit: 32180.9, today: -1480.2 },
};

/** 持仓演示数据 */
const HOLDINGS = [
  { code: '600519', name: '贵州茅台', mkt: 'CN', qty: 10, cost: 1520 },
  { code: '300750', name: '宁德时代', mkt: 'CN', qty: 100, cost: 352.8 },
  { code: '00700', name: '腾讯控股', mkt: 'HK', qty: 200, cost: 520.4 },
  { code: '01810', name: '小米集团-W', mkt: 'HK', qty: 2000, cost: 38.6 },
  { code: 'NVDA', name: '英伟达', mkt: 'US', qty: 50, cost: 142.3 },
  { code: 'TSLA', name: '特斯拉', mkt: 'US', qty: 20, cost: 398.5 },
];

export function OpenScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, up, down } = useTheme();
  const [cur, setCur] = useState<Cur>('CNY');

  const opened = useAppStore((s) => s.account.opened);
  const logged = useAppStore((s) => s.user.logged);

  const bal = BALANCE[cur];
  const total = bal.cash + bal.marketValue;

  const filtered = HOLDINGS.filter((h) =>
    cur === 'CNY' ? h.mkt === 'CN' : cur === 'HKD' ? h.mkt === 'HK' : h.mkt === 'US',
  );

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top }}>
        <NavBar
          title="交易大厅"
          right={
            <Pressable
              onPress={() => navigation.navigate('Feature', { name: '我的订单' })}
              hitSlop={8}
            >
              <Text style={[st.navRight, { color: colors.ac, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
                订单
              </Text>
            </Pressable>
          }
        />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
        showsVerticalScrollIndicator={false}
      >
        {/* 资产概览 */}
        <Block style={st.heroBlock}>
          <View style={st.heroTop}>
            <Text style={[st.heroLabel, { color: colors.t2, fontSize: FONT_SIZE.caption * fontScale }]}>
              可用资金 ({cur})
            </Text>
            <View style={st.curRow}>
              {CURRENCIES.map((c) => {
                const active = c === cur;
                return (
                  <Pressable
                    key={c}
                    onPress={() => setCur(c)}
                    style={[
                      st.curChip,
                      active && { backgroundColor: colors.ac, borderColor: colors.ac },
                    ]}
                  >
                    <Text
                      style={[
                        st.curChipText,
                        {
                          color: active ? colors.card : colors.t3,
                          fontSize: FONT_SIZE.caption * fontScale,
                        },
                      ]}
                    >
                      {c}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <Text
            style={[
              st.heroAmount,
              { color: colors.t1, fontSize: FONT_SIZE.display * 0.75, fontVariant: ['tabular-nums'] },
            ]}
          >
            {total.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </Text>

          <View style={st.heroStats}>
            <View style={st.heroStat}>
              <Text style={[st.heroStatLabel, { color: colors.t3, fontSize: FONT_SIZE.caption * fontScale }]}>
                持仓市值
              </Text>
              <Text
                style={[
                  st.heroStatValue,
                  { color: colors.t1, fontSize: FONT_SIZE.bodyLg * fontScale },
                ]}
              >
                {bal.marketValue.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </Text>
            </View>
            <View style={st.heroStat}>
              <Text style={[st.heroStatLabel, { color: colors.t3, fontSize: FONT_SIZE.caption * fontScale }]}>
                持仓盈亏
              </Text>
              <Text
                style={[
                  st.heroStatValue,
                  {
                    color: bal.profit >= 0 ? up : down,
                    fontSize: FONT_SIZE.bodyLg * fontScale,
                  },
                ]}
              >
                {bal.profit >= 0 ? '+' : ''}
                {bal.profit.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </Text>
            </View>
            <View style={st.heroStat}>
              <Text style={[st.heroStatLabel, { color: colors.t3, fontSize: FONT_SIZE.caption * fontScale }]}>
                当日盈亏
              </Text>
              <Text
                style={[
                  st.heroStatValue,
                  {
                    color: bal.today >= 0 ? up : down,
                    fontSize: FONT_SIZE.bodyLg * fontScale,
                  },
                ]}
              >
                {bal.today >= 0 ? '+' : ''}
                {bal.today.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </Text>
            </View>
          </View>
        </Block>

        {/* 快捷按钮 */}
        <Block>
          <View style={st.quickRow}>
            {['资金存入', '资金提取', '交易大厅', '资金转换', '我的订单'].map((label) => (
              <Pressable
                key={label}
                onPress={() => navigation.navigate('Feature', { name: label })}
                style={({ pressed }) => [st.quickItem, pressed && { opacity: 0.6 }]}
              >
                <View style={[st.quickDot, { backgroundColor: colors.tint }]}>
                  <Text style={[st.quickDotText, { color: colors.ac, fontSize: 12 }]}>
                    {label.slice(0, 1)}
                  </Text>
                </View>
                <Text
                  style={[st.quickLabel, { color: colors.t1, fontSize: FONT_SIZE.caption * fontScale }]}
                >
                  {label}
                </Text>
              </Pressable>
            ))}
          </View>
        </Block>

        {/* 未登录 / 未开户 提示 */}
        {!logged ? (
          <Block>
            <SectionHeader title="登录后查看资产" />
            <View style={st.hintBox}>
              <Text style={[st.hintText, { color: colors.t3, fontSize: FONT_SIZE.body * fontScale }]}>
                注册并完成开户，即可查看持仓、资金与订单
              </Text>
              <Pressable
                onPress={() => navigation.navigate('Feature', { name: '登录' })}
                style={[st.hintBtn, { backgroundColor: colors.ac }]}
              >
                <Text style={[st.hintBtnText, { color: colors.card }]}>去登录</Text>
              </Pressable>
            </View>
          </Block>
        ) : !opened ? (
          <Block>
            <SectionHeader title="开户进度" />
            <View style={st.hintBox}>
              <Text style={[st.hintText, { color: colors.t3, fontSize: FONT_SIZE.body * fontScale }]}>
                完成实名认证、绑卡与风险测评后即可交易
              </Text>
              <Pressable
                onPress={() => navigation.navigate('Feature', { name: '开户' })}
                style={[st.hintBtn, { backgroundColor: colors.ac }]}
              >
                <Text style={[st.hintBtnText, { color: colors.card }]}>去开户</Text>
              </Pressable>
            </View>
          </Block>
        ) : (
          <Block>
            <SectionHeader title="我的持仓" extra={`${filtered.length} 只`} />
            {filtered.map((h) => (
              <Pressable
                key={h.code}
                onPress={() => navigation.navigate('Trade', { code: h.code, side: 'sell' })}
                style={({ pressed }) => [
                  st.holdRow,
                  { borderBottomColor: colors.line },
                  pressed && { opacity: 0.7 },
                ]}
              >
                <View style={st.holdName}>
                  <Text style={[st.holdTitle, { color: colors.t1, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
                    {h.name}
                  </Text>
                  <Text style={[st.holdSub, { color: colors.t3, fontSize: FONT_SIZE.caption * fontScale }]}>
                    {h.mkt} · {h.qty} 股 · 成本 {h.cost}
                  </Text>
                </View>
                <Text style={[st.holdAction, { color: colors.ac, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
                  卖出
                </Text>
              </Pressable>
            ))}
            {filtered.length === 0 && (
              <Text style={[st.hintText, { color: colors.t3, fontSize: FONT_SIZE.body * fontScale, padding: 16 }]}>
                该币种暂无持仓
              </Text>
            )}
          </Block>
        )}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
  navRight: { fontWeight: '500' },
  heroBlock: { padding: 16, paddingBottom: 12 },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroLabel: {},
  curRow: { flexDirection: 'row', gap: 6 },
  curChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  curChipText: { fontWeight: '600' },
  heroAmount: { fontWeight: '700', marginVertical: 6 },
  heroStats: { flexDirection: 'row', marginTop: 4 },
  heroStat: { flex: 1 },
  heroStatLabel: { marginBottom: 4 },
  heroStatValue: { fontWeight: '600' },
  quickRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 6,
    paddingVertical: 14,
  },
  quickItem: { width: '20%', alignItems: 'center', gap: 6 },
  quickDot: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickDotText: { fontWeight: '700' },
  quickLabel: { textAlign: 'center' },
  hintBox: { padding: 16, alignItems: 'center', gap: 12 },
  hintText: { textAlign: 'center' },
  hintBtn: { paddingHorizontal: 24, paddingVertical: 8, borderRadius: 18 },
  hintBtnText: { fontWeight: '500' },
  holdRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  holdName: { flex: 1 },
  holdTitle: { fontWeight: '500' },
  holdSub: { marginTop: 3 },
  holdAction: { fontWeight: '600' },
});
