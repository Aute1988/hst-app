import React, { useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { FONT_SIZE } from '../theme/tokens';
import { NavBar, Block, SectionHeader, Segmented, Button } from '../components/ui';
import { IPO_LIST } from '../data/quotes';
import { fmtMoney } from '../utils/format';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

type SubTab = 'open' | 'pending' | 'listed';
type MainTab = 'subscribe' | 'mine';

const SUB_TABS: { label: string; value: SubTab }[] = [
  { label: '可申购', value: 'open' },
  { label: '待上市', value: 'pending' },
  { label: '已上市', value: 'listed' },
];

export function IpoScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale } = useTheme();
  const [main, setMain] = useState<MainTab>('subscribe');
  const [sub, setSub] = useState<SubTab>('open');
  const [selected, setSelected] = useState<string | null>(null);
  const [lots, setLots] = useState('1');

  const list = IPO_LIST.filter((i) => i.status === sub);

  const current = IPO_LIST.find((i) => i.code === selected);
  const totalAmount = current ? current.price * current.lotSize * (Number(lots) || 0) : 0;

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top }}>
        <NavBar title="新股中心" onBack={() => navigation.goBack()} />
      </View>

      {/* 申购 / 我的 切换 */}
      <View style={[st.mainTabs, { backgroundColor: colors.card }]}>
        {(['subscribe', 'mine'] as const).map((t) => {
          const active = t === main;
          return (
            <Pressable
              key={t}
              onPress={() => setMain(t)}
              style={[
                st.mainTab,
                active && { backgroundColor: colors.ac, borderRadius: 6 },
              ]}
            >
              <Text
                style={{
                  color: active ? colors.card : colors.t3,
                  fontSize: FONT_SIZE.bodyLg * fontScale,
                  fontWeight: active ? '600' : '400',
                }}
              >
                {t === 'subscribe' ? '申购' : '我的'}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 90 }}
        showsVerticalScrollIndicator={false}
      >
        {main === 'subscribe' ? (
          <>
            <View style={{ paddingHorizontal: 16, paddingVertical: 8 }}>
              <Segmented options={SUB_TABS} value={sub} onChange={setSub} />
            </View>

            {list.length === 0 && (
              <View style={st.empty}>
                <Text style={{ color: colors.t3, fontSize: FONT_SIZE.bodyLg * fontScale }}>暂无数据</Text>
              </View>
            )}

            {list.map((ipo) => (
              <Block key={ipo.code}>
                <View style={st.card}>
                  <View style={st.cardTop}>
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[st.ipoName, { color: colors.t1, fontSize: FONT_SIZE.title * fontScale }]}
                      >
                        {ipo.name}
                      </Text>
                      <Text
                        style={[st.ipoCode, { color: colors.t3, fontSize: FONT_SIZE.caption * fontScale }]}
                      >
                        {ipo.market} {ipo.code}
                      </Text>
                    </View>
                    <View style={[st.statusTag, { backgroundColor: colors.tint }]}>
                      <Text style={{ color: colors.ac, fontSize: FONT_SIZE.caption * fontScale }}>
                        {ipo.status === 'open' ? '招股中' : ipo.status === 'pending' ? '待上市' : '已上市'}
                      </Text>
                    </View>
                  </View>

                  <View style={st.kvRow}>
                    {[
                      { label: '招股价', value: fmtMoney(ipo.price) },
                      { label: '每手', value: `${ipo.lotSize} 股` },
                      { label: '中签率', value: ipo.winRate < 1 ? `${(ipo.winRate * 100).toFixed(2)}%` : `${ipo.winRate}%` },
                      { label: '截止', value: ipo.deadline },
                    ].map((kv) => (
                      <View key={kv.label} style={st.kvItem}>
                        <Text style={[st.kvLabel, { color: colors.t3, fontSize: FONT_SIZE.caption * fontScale }]}>
                          {kv.label}
                        </Text>
                        <Text
                          style={[st.kvValue, { color: colors.t1, fontSize: FONT_SIZE.bodyLg * fontScale }]}
                        >
                          {kv.value}
                        </Text>
                      </View>
                    ))}
                  </View>

                  <Pressable
                    onPress={() => {
                      setSelected(ipo.code);
                      setLots('1');
                    }}
                    style={({ pressed }) => [
                      st.ipoBtn,
                      { backgroundColor: colors.ac },
                      pressed && { opacity: 0.85 },
                    ]}
                  >
                    <Text style={[st.ipoBtnText, { color: colors.card }]}>立即申购</Text>
                  </Pressable>
                </View>
              </Block>
            ))}
          </>
        ) : (
          <>
            {/* 我的申购统计 */}
            <Block>
              <View style={st.statRow}>
                {[
                  { label: '申购笔数', value: '3' },
                  { label: '冻结资金', value: '¥12,345.00' },
                  { label: '中签数', value: '1' },
                ].map((s) => (
                  <View key={s.label} style={st.statItem}>
                    <Text style={[st.statLabel, { color: colors.t3, fontSize: FONT_SIZE.caption * fontScale }]}>
                      {s.label}
                    </Text>
                    <Text style={[st.statValue, { color: colors.t1, fontSize: FONT_SIZE.title * fontScale }]}>
                      {s.value}
                    </Text>
                  </View>
                ))}
              </View>
            </Block>

            <Block>
              <SectionHeader title="我的申购" />
              {IPO_LIST.slice(0, 2).map((ipo) => (
                <View key={ipo.code} style={st.mineRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[st.ipoName, { color: colors.t1, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
                      {ipo.name}
                    </Text>
                    <Text style={[st.ipoCode, { color: colors.t3, fontSize: FONT_SIZE.caption * fontScale }]}>
                      现金 · {ipo.lotSize} 股 · 上市日待定
                    </Text>
                  </View>
                  <Text
                    style={[st.mineAmount, { color: colors.t1, fontSize: FONT_SIZE.bodyLg * fontScale }]}
                  >
                    {fmtMoney(ipo.price * ipo.lotSize)}
                  </Text>
                </View>
              ))}
            </Block>
          </>
        )}
      </ScrollView>

      {/* 申购面板 */}
      {selected && current && (
        <View
          style={[
            st.panel,
            { backgroundColor: colors.card, borderTopColor: colors.line, paddingBottom: insets.bottom },
          ]}
        >
          <View style={st.panelTop}>
            <Text style={[st.panelTitle, { color: colors.t1, fontSize: FONT_SIZE.title * fontScale }]}>
              {current.name} {current.code}
            </Text>
            <Pressable onPress={() => setSelected(null)} hitSlop={8}>
              <Text style={{ color: colors.t3, fontSize: 20 }}>✕</Text>
            </Pressable>
          </View>

          <View style={st.panelKv}>
            <Text style={{ color: colors.t3, fontSize: FONT_SIZE.body * fontScale }}>
              招股价 {fmtMoney(current.price)} · 每手 {current.lotSize} 股
            </Text>
            <Text style={{ color: colors.t3, fontSize: FONT_SIZE.body * fontScale }}>
              中签率 {current.winRate < 1 ? `${(current.winRate * 100).toFixed(2)}%` : `${current.winRate}%`} · 仅现金申购
            </Text>
          </View>

          <View style={st.lotsRow}>
            <Text style={{ color: colors.t3, fontSize: FONT_SIZE.bodyLg * fontScale }}>申购手数</Text>
            <View style={st.lotsChips}>
              {['1', '2', '5', '10', '20'].map((l) => (
                <Pressable
                  key={l}
                  onPress={() => setLots(l)}
                  style={[
                    st.lotsChip,
                    {
                      borderColor: lots === l ? colors.ac : colors.line,
                      backgroundColor: lots === l ? colors.tint : 'transparent',
                    },
                  ]}
                >
                  <Text style={{ color: lots === l ? colors.ac : colors.t3, fontSize: FONT_SIZE.body * fontScale }}>
                    {l}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={st.panelFoot}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.t3, fontSize: FONT_SIZE.caption * fontScale }}>申购金额</Text>
              <Text style={[st.panelAmount, { color: colors.t1, fontSize: FONT_SIZE.title * fontScale }]}>
                {fmtMoney(totalAmount)}
              </Text>
            </View>
            <Button label="确认申购" onPress={() => setSelected(null)} style={{ paddingHorizontal: 32 }} />
          </View>
        </View>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
  mainTabs: { flexDirection: 'row', padding: 8, gap: 8 },
  mainTab: { flex: 1, alignItems: 'center', paddingVertical: 8 },
  card: { padding: 16 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start' },
  ipoName: { fontWeight: '600' },
  ipoCode: { marginTop: 3 },
  statusTag: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 3 },
  kvRow: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 14 },
  kvItem: { width: '50%', paddingVertical: 6 },
  kvLabel: { marginBottom: 3 },
  kvValue: { fontWeight: '600' },
  ipoBtn: {
    marginTop: 14,
    alignItems: 'center',
    paddingVertical: 11,
    borderRadius: 8,
  },
  ipoBtnText: { fontWeight: '600', fontSize: FONT_SIZE.bodyLg },
  empty: { alignItems: 'center', paddingVertical: 60 },
  statRow: { flexDirection: 'row', paddingVertical: 16 },
  statItem: { flex: 1, alignItems: 'center' },
  statLabel: { marginBottom: 5 },
  statValue: { fontWeight: '600' },
  mineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'transparent',
  },
  mineAmount: { fontWeight: '600' },
  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingTop: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
  },
  panelTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  panelTitle: { fontWeight: '600' },
  panelKv: { marginTop: 10, gap: 4 },
  lotsRow: { marginTop: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  lotsChips: { flexDirection: 'row', gap: 8 },
  lotsChip: {
    minWidth: 34,
    alignItems: 'center',
    paddingVertical: 5,
    paddingHorizontal: 8,
    borderRadius: 4,
    borderWidth: 1,
  },
  panelFoot: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16 },
  panelAmount: { fontWeight: '700', marginTop: 2 },
});
