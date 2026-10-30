import React, { useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { FONT_SIZE } from '../theme/tokens';
import { NavBar, Block, Segmented, Button } from '../components/ui';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

type Tab = 'cards' | 'addr';

const TABS = [
  { label: '银行卡', value: 'cards' as const },
  { label: 'USDT 地址', value: 'addr' as const },
];

const CARDS = [
  { bank: '招商银行', branch: '深圳分行 科技园支行', tail: '8888', holder: '张三', isDefault: true },
  { bank: '中国银行', branch: '香港分行 中环支行', tail: '6666', holder: '张三', isDefault: false },
];

const ADDRS = [
  { net: 'TRC20', addr: 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE', remark: '常用', isDefault: true },
  { net: 'ERC20', addr: '0x8Ba1f109551bD432803012645Ac136ddd64DBA72', remark: '', isDefault: false },
];

export function AccountCenterScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale } = useTheme();
  const [tab, setTab] = useState<Tab>('cards');

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top }}>
        <NavBar title="账户中心" onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ paddingHorizontal: 16, paddingVertical: 8 }}>
          <Segmented options={TABS} value={tab} onChange={setTab} />
        </View>

        {tab === 'cards' ? (
          <>
            {CARDS.map((c) => (
              <Block key={c.tail}>
                <View style={st.card}>
                  <View style={st.cardTop}>
                    <View style={[st.bankLogo, { backgroundColor: colors.tint }]}>
                      <Text style={{ color: colors.ac, fontWeight: '700' }}>{c.bank.slice(0, 1)}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[st.bankName, { color: colors.t1, fontSize: FONT_SIZE.title * fontScale }]}>
                        {c.bank}
                      </Text>
                      <Text style={[st.branch, { color: colors.t3, fontSize: FONT_SIZE.caption * fontScale }]}>
                        {c.branch}
                      </Text>
                    </View>
                    {c.isDefault ? (
                      <View style={[st.defTag, { backgroundColor: colors.tint }]}>
                        <Text style={{ color: colors.ac, fontSize: FONT_SIZE.caption * fontScale }}>默认</Text>
                      </View>
                    ) : null}
                  </View>

                  <View style={st.cardBottom}>
                    <Text style={[st.cardNo, { color: colors.t1, fontSize: FONT_SIZE.title * fontScale }]}>
                      **** **** **** {c.tail}
                    </Text>
                    <Text style={[st.holder, { color: colors.t3, fontSize: FONT_SIZE.caption * fontScale }]}>
                      持卡人 {c.holder}
                    </Text>
                  </View>

                  <View style={st.cardActions}>
                    {!c.isDefault && (
                      <Pressable style={[st.cardAction, { borderColor: colors.line }]}>
                        <Text style={{ color: colors.t3, fontSize: FONT_SIZE.body * fontScale }}>设为默认</Text>
                      </Pressable>
                    )}
                    <Pressable style={[st.cardAction, { borderColor: colors.line }]}>
                      <Text style={{ color: colors.t3, fontSize: FONT_SIZE.body * fontScale }}>删除</Text>
                    </Pressable>
                  </View>
                </View>
              </Block>
            ))}

            <Block>
              <Button
                label="添加银行卡"
                variant="outline"
                onPress={() => navigation.navigate('Feature', { name: '添加银行卡' })}
                style={{ marginHorizontal: 16, marginTop: 4 }}
              />
            </Block>
          </>
        ) : (
          <>
            {ADDRS.map((a) => (
              <Block key={a.net}>
                <View style={st.card}>
                  <View style={st.cardTop}>
                    <View style={[st.bankLogo, { backgroundColor: colors.tint }]}>
                      <Text style={{ color: colors.ac, fontWeight: '700', fontSize: 11 }}>{a.net}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[st.bankName, { color: colors.t1, fontSize: FONT_SIZE.title * fontScale }]}>
                        {a.net}
                        {a.remark ? ` · ${a.remark}` : ''}
                      </Text>
                    </View>
                    {a.isDefault ? (
                      <View style={[st.defTag, { backgroundColor: colors.tint }]}>
                        <Text style={{ color: colors.ac, fontSize: FONT_SIZE.caption * fontScale }}>默认</Text>
                      </View>
                    ) : null}
                  </View>

                  <Text
                    numberOfLines={1}
                    style={[st.addr, { color: colors.t2, fontSize: FONT_SIZE.body * fontScale }]}
                  >
                    {a.addr}
                  </Text>

                  <View style={st.cardActions}>
                    <Pressable style={[st.cardAction, { borderColor: colors.line }]}>
                      <Text style={{ color: colors.t3, fontSize: FONT_SIZE.body * fontScale }}>复制</Text>
                    </Pressable>
                    {!a.isDefault && (
                      <Pressable style={[st.cardAction, { borderColor: colors.line }]}>
                        <Text style={{ color: colors.t3, fontSize: FONT_SIZE.body * fontScale }}>设为默认</Text>
                      </Pressable>
                    )}
                    <Pressable style={[st.cardAction, { borderColor: colors.line }]}>
                      <Text style={{ color: colors.t3, fontSize: FONT_SIZE.body * fontScale }}>删除</Text>
                    </Pressable>
                  </View>
                </View>
              </Block>
            ))}

            <Block>
              <Button
                label="添加 USDT 地址"
                variant="outline"
                onPress={() => navigation.navigate('Feature', { name: '添加 USDT 地址' })}
                style={{ marginHorizontal: 16, marginTop: 4 }}
              />
            </Block>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
  card: { padding: 16 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  bankLogo: {
    width: 40,
    height: 40,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bankName: { fontWeight: '600' },
  branch: { marginTop: 3 },
  defTag: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 3 },
  cardBottom: { marginTop: 16 },
  cardNo: { fontWeight: '600', fontVariant: ['tabular-nums'] },
  holder: { marginTop: 6 },
  addr: { marginTop: 14, fontVariant: ['tabular-nums'] },
  cardActions: { flexDirection: 'row', gap: 10, marginTop: 16 },
  cardAction: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
  },
});
