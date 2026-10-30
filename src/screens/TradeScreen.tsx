import React, { useState } from 'react';
import { View, Text, ScrollView, Pressable, TextInput, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { FONT_SIZE } from '../theme/tokens';
import { NavBar, Block, SectionHeader, Segmented } from '../components/ui';
import { QUOTES, MARKET_RULES } from '../data/quotes';
import { useAppStore } from '../store/useAppStore';
import { fx, fmtMoney } from '../utils/format';
import type { RootStackParamList } from '../navigation/routes';
import type { MarketKey } from '../types/market';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Rt = RouteProp<RootStackParamList, 'Trade'>;

const MK_OPTIONS: { label: string; value: MarketKey }[] = [
  { label: 'A股', value: 'CN' },
  { label: '港股', value: 'HK' },
  { label: '美股', value: 'US' },
];

export function TradeScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Rt>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, up, down } = useTheme();

  const initial = route.params?.code ? QUOTES[route.params.code] : undefined;
  const [mk, setMk] = useState<MarketKey>(initial?.mkt ?? 'CN');
  const [side, setSide] = useState<'buy' | 'sell'>(route.params?.side ?? 'buy');
  const [code] = useState(initial?.code ?? '');
  const [price, setPrice] = useState(initial ? String(initial.p) : '');
  const [qty, setQty] = useState('100');
  const [orderType, setOrderType] = useState<'limit' | 'market'>(
    initial && !MARKET_RULES[initial.mkt].limit ? 'market' : 'limit',
  );

  const addOrder = useAppStore((s) => s.addOrder);
  const logged = useAppStore((s) => s.user.logged);

  const q = QUOTES[code];
  const rules = MARKET_RULES[mk];

  /** 参考价：限价单用输入价，市价单用最新价 */
  const refPrice = orderType === 'market' ? (q?.p ?? 0) : Number(price) || 0;
  const amount = refPrice * (Number(qty) || 0);

  /** 可用资金（演示） */
  const available = mk === 'CN' ? 3885000 : mk === 'HK' ? 1248600 : 486200;
  /** 可卖数量（演示） */
  const maxSellable = q ? Math.floor(available / Math.max(q.p, 1)) : 0;

  const submit = () => {
    if (!logged) {
      navigation.navigate('Feature', { name: '登录' });
      return;
    }
    if (!q) return;
    if (!rules[orderType]) {
      // 港股/美股仅支持市价单
      setOrderType('market');
      return;
    }
    addOrder({
      code: q.code,
      name: q.name,
      market: q.mkt,
      side,
      type: orderType,
      price: refPrice,
      qty: Number(qty) || 0,
      amount,
    });
    navigation.goBack();
  };

  const quickQty = (ratio: number) => {
    const max = side === 'buy' ? Math.floor(available / Math.max(refPrice, 1)) : maxSellable;
    setQty(String(Math.floor((max * ratio) / 100) * 100));
  };

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top }}>
        <NavBar title="下单" onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 90 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* 买 / 卖 */}
        <View style={[st.sideRow, { backgroundColor: colors.card }]}>
          {(['buy', 'sell'] as const).map((s) => {
            const active = s === side;
            const c = s === 'buy' ? up : down;
            return (
              <Pressable
                key={s}
                onPress={() => setSide(s)}
                style={[
                  st.sideItem,
                  { borderBottomWidth: 2, borderBottomColor: active ? c : 'transparent' },
                ]}
              >
                <Text
                  style={[
                    st.sideText,
                    {
                      color: active ? c : colors.t3,
                      fontSize: FONT_SIZE.title * fontScale,
                      fontWeight: active ? '600' : '400',
                    },
                  ]}
                >
                  {s === 'buy' ? '买入' : '卖出'}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* 市场切换 */}
        <Block>
          <SectionHeader title="市场" />
          <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
            <Segmented options={MK_OPTIONS} value={mk} onChange={setMk} />
          </View>

          {/* 订单类型 */}
          <View style={st.fieldRow}>
            <Text style={[st.fieldLabel, { color: colors.t3, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
              订单类型
            </Text>
            <View style={st.typeRow}>
              {(['limit', 'market'] as const).map((t) => {
                const enabled = rules[t];
                const active = orderType === t;
                return (
                  <Pressable
                    key={t}
                    disabled={!enabled}
                    onPress={() => setOrderType(t)}
                    style={[
                      st.typeChip,
                      {
                        borderColor: active ? colors.ac : colors.line,
                        backgroundColor: active ? colors.tint : 'transparent',
                        opacity: enabled ? 1 : 0.4,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: active ? colors.ac : colors.t3,
                        fontSize: FONT_SIZE.body * fontScale,
                      }}
                    >
                      {t === 'limit' ? '限价单' : '市价单'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* 股票 */}
          <Pressable
            onPress={() => navigation.navigate('Search')}
            style={[st.fieldRow, { borderBottomColor: colors.line }]}
          >
            <Text style={[st.fieldLabel, { color: colors.t3, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
              股票
            </Text>
            <View style={st.fieldValueWrap}>
              <Text
                style={[
                  st.fieldValue,
                  { color: q ? colors.t1 : colors.t3, fontSize: FONT_SIZE.bodyLg * fontScale },
                ]}
              >
                {q ? `${q.name} ${q.code}` : '请选择'}
              </Text>
              <Text style={{ color: colors.t3 }}>›</Text>
            </View>
          </Pressable>

          {/* 价格 */}
          <View style={[st.fieldRow, { borderBottomColor: colors.line }]}>
            <Text style={[st.fieldLabel, { color: colors.t3, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
              价格
            </Text>
            {rules.limit ? (
              <TextInput
                value={price}
                onChangeText={setPrice}
                keyboardType="decimal-pad"
                style={[
                  st.input,
                  { color: colors.t1, fontSize: FONT_SIZE.bodyLg * fontScale },
                ]}
                placeholder="0.00"
                placeholderTextColor={colors.t3}
              />
            ) : (
              <Text style={[st.fieldValue, { color: colors.t3, fontSize: FONT_SIZE.body * fontScale }]}>
                以市价成交 · 参考价 {q ? fx(q.p, q.d) : '-'}
              </Text>
            )}
          </View>

          {/* 数量 */}
          <View style={[st.fieldRow, { borderBottomColor: colors.line }]}>
            <Text style={[st.fieldLabel, { color: colors.t3, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
              数量
            </Text>
            <View style={st.qtyRow}>
              <Pressable
                onPress={() => setQty(String(Math.max(0, (Number(qty) || 0) - 100)))}
                style={[st.qtyBtn, { borderColor: colors.line }]}
              >
                <Text style={{ color: colors.t1 }}>−</Text>
              </Pressable>
              <TextInput
                value={qty}
                onChangeText={setQty}
                keyboardType="number-pad"
                style={[
                  st.qtyInput,
                  { color: colors.t1, fontSize: FONT_SIZE.bodyLg * fontScale },
                ]}
              />
              <Pressable
                onPress={() => setQty(String((Number(qty) || 0) + 100))}
                style={[st.qtyBtn, { borderColor: colors.line }]}
              >
                <Text style={{ color: colors.t1 }}>+</Text>
              </Pressable>
            </View>
          </View>

          {/* 快捷比例 */}
          <View style={st.quickRow}>
            {[
              { label: '1/4', ratio: 0.25 },
              { label: '1/3', ratio: 1 / 3 },
              { label: '1/2', ratio: 0.5 },
              { label: '全仓', ratio: 1 },
            ].map((r) => (
              <Pressable
                key={r.label}
                onPress={() => quickQty(r.ratio)}
                style={[st.quickChip, { borderColor: colors.line }]}
              >
                <Text style={[st.quickChipText, { color: colors.t3, fontSize: FONT_SIZE.body * fontScale }]}>
                  {r.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </Block>

        {/* 可买 / 可卖 / 预估金额 */}
        <Block>
          <View style={st.infoRow}>
            <Text style={[st.infoLabel, { color: colors.t3, fontSize: FONT_SIZE.body * fontScale }]}>
              最大可{side === 'buy' ? '买' : '卖'}
            </Text>
            <Text style={[st.infoValue, { color: colors.t1, fontSize: FONT_SIZE.body * fontScale }]}>
              {side === 'buy'
                ? `${fmtMoney(Math.floor(available / Math.max(refPrice, 1)))} 股`
                : `${maxSellable} 股`}
            </Text>
          </View>
          <View style={st.infoRow}>
            <Text style={[st.infoLabel, { color: colors.t3, fontSize: FONT_SIZE.body * fontScale }]}>
              预估金额
            </Text>
            <Text
              style={[
                st.infoValue,
                { color: colors.t1, fontSize: FONT_SIZE.bodyLg * fontScale, fontWeight: '600' },
              ]}
            >
              {fmtMoney(amount)}
            </Text>
          </View>
          <View style={st.infoRow}>
            <Text style={[st.infoLabel, { color: colors.t3, fontSize: FONT_SIZE.body * fontScale }]}>
              可用资金
            </Text>
            <Text style={[st.infoValue, { color: colors.t1, fontSize: FONT_SIZE.body * fontScale }]}>
              {fmtMoney(available)}
            </Text>
          </View>
        </Block>

        {/* 五档盘口 */}
        {q && (
          <Block>
            <SectionHeader title="五档盘口" />
            <View style={st.orderBook}>
              {[
                { label: '卖五', price: q.p * 1.03, vol: 1200 },
                { label: '卖四', price: q.p * 1.02, vol: 860 },
                { label: '卖三', price: q.p * 1.01, vol: 2400 },
                { label: '卖二', price: q.p * 1.005, vol: 540 },
                { label: '卖一', price: q.p, vol: 1890 },
              ].map((l) => (
                <View key={l.label} style={st.bookRow}>
                  <Text style={[st.bookLabel, { color: down, fontSize: FONT_SIZE.body * fontScale }]}>
                    {l.label}
                  </Text>
                  <Text style={[st.bookPrice, { color: down, fontSize: FONT_SIZE.body * fontScale }]}>
                    {fx(l.price, q.d)}
                  </Text>
                  <Text style={[st.bookVol, { color: colors.t3, fontSize: FONT_SIZE.caption * fontScale }]}>
                    {l.vol}
                  </Text>
                </View>
              ))}
              <View style={[st.bookRow, { borderTopColor: colors.line, borderTopWidth: StyleSheet.hairlineWidth }]}>
                <Text style={[st.bookLabel, { color: colors.t1, fontSize: FONT_SIZE.body * fontScale }]}>
                  现价
                </Text>
                <Text style={[st.bookPrice, { color: colors.t1, fontSize: FONT_SIZE.body * fontScale }]}>
                  {fx(q.p, q.d)}
                </Text>
                <Text />
              </View>
              {[
                { label: '买一', price: q.p * 0.995, vol: 1420 },
                { label: '买二', price: q.p * 0.99, vol: 660 },
                { label: '买三', price: q.p * 0.985, vol: 2100 },
                { label: '买四', price: q.p * 0.98, vol: 380 },
                { label: '买五', price: q.p * 0.975, vol: 920 },
              ].map((l) => (
                <View key={l.label} style={st.bookRow}>
                  <Text style={[st.bookLabel, { color: up, fontSize: FONT_SIZE.body * fontScale }]}>
                    {l.label}
                  </Text>
                  <Text style={[st.bookPrice, { color: up, fontSize: FONT_SIZE.body * fontScale }]}>
                    {fx(l.price, q.d)}
                  </Text>
                  <Text style={[st.bookVol, { color: colors.t3, fontSize: FONT_SIZE.caption * fontScale }]}>
                    {l.vol}
                  </Text>
                </View>
              ))}
            </View>
          </Block>
        )}
      </ScrollView>

      {/* 提交按钮（位于盘口下方） */}
      <View
        style={[
          st.submitBar,
          { backgroundColor: colors.card, borderTopColor: colors.line, paddingBottom: insets.bottom },
        ]}
      >
        <View style={{ flex: 1 }}>
          <Text style={[st.submitLabel, { color: colors.t3, fontSize: FONT_SIZE.caption * fontScale }]}>
            {side === 'buy' ? '买入' : '卖出'} {qty || 0} 股
          </Text>
          <Text
            style={[
              st.submitAmount,
              { color: colors.t1, fontSize: FONT_SIZE.title * fontScale },
            ]}
          >
            {fmtMoney(amount)}
          </Text>
        </View>
        <Pressable
          onPress={submit}
          style={({ pressed }) => [
            st.submitBtn,
            { backgroundColor: side === 'buy' ? up : down },
            pressed && { opacity: 0.85 },
          ]}
        >
          <Text style={[st.submitBtnText, { color: '#FFFFFF' }]}>
            {side === 'buy' ? '买入' : '卖出'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
  sideRow: { flexDirection: 'row', marginTop: 8 },
  sideItem: { flex: 1, alignItems: 'center', paddingVertical: 12 },
  sideText: {},
  fieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  fieldLabel: {},
  fieldValueWrap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fieldValue: {},
  input: { flex: 1, textAlign: 'right', padding: 0 },
  typeRow: { flexDirection: 'row', gap: 8 },
  typeChip: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 4,
    borderWidth: 1,
  },
  qtyRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  qtyBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyInput: { width: 80, textAlign: 'center', padding: 0 },
  quickRow: { flexDirection: 'row', gap: 10, padding: 16 },
  quickChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 7,
    borderRadius: 4,
    borderWidth: 1,
  },
  quickChipText: {},
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  infoLabel: {},
  infoValue: {},
  orderBook: { paddingHorizontal: 16, paddingBottom: 16 },
  bookRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4 },
  bookLabel: { width: 50 },
  bookPrice: { flex: 1, textAlign: 'right' },
  bookVol: { width: 60, textAlign: 'right' },
  submitBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  submitLabel: {},
  submitAmount: { fontWeight: '700', marginTop: 2 },
  submitBtn: {
    paddingHorizontal: 40,
    paddingVertical: 12,
    borderRadius: 8,
  },
  submitBtnText: { fontWeight: '600', fontSize: FONT_SIZE.bodyLg },
});
