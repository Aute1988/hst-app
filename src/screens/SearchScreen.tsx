import React, { useState, useMemo } from 'react';
import { View, Text, Pressable, TextInput, StyleSheet, FlatList } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { FONT_SIZE } from '../theme/tokens';
import { NavBar, Segmented } from '../components/ui';
import { QUOTES } from '../data/quotes';
import { useAppStore } from '../store/useAppStore';
import { fx, fmtPercent, direction } from '../utils/format';
import type { RootStackParamList } from '../navigation/routes';
import type { MarketKey } from '../types/market';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const MK_OPTIONS: { label: string; value: MarketKey | 'all' }[] = [
  { label: '全部', value: 'all' },
  { label: 'A股', value: 'CN' },
  { label: '港股', value: 'HK' },
  { label: '美股', value: 'US' },
];

export function SearchScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, up, down } = useTheme();
  const [keyword, setKeyword] = useState('');
  const [mk, setMk] = useState<MarketKey | 'all'>('all');

  const watchlist = useAppStore((s) => s.watchlist);
  const toggleWatch = useAppStore((s) => s.toggleWatch);

  const results = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return Object.keys(QUOTES).filter((code) => {
      const q = QUOTES[code];
      if (mk !== 'all' && q.mkt !== mk) return false;
      if (!kw) return true;
      return q.name.toLowerCase().includes(kw) || q.code.toLowerCase().includes(kw);
    });
  }, [keyword, mk]);

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top }}>
        <NavBar title="搜索" onBack={() => navigation.goBack()} />
      </View>

      <View style={st.searchBar}>
        <View style={[st.inputWrap, { backgroundColor: colors.tint }]}>
          <TextInput
            value={keyword}
            onChangeText={setKeyword}
            placeholder="搜索股票名称 / 代码"
            placeholderTextColor={colors.t3}
            style={[st.input, { color: colors.t1, fontSize: FONT_SIZE.bodyLg * fontScale }]}
            autoFocus
            returnKeyType="search"
          />
          {keyword.length > 0 && (
            <Pressable onPress={() => setKeyword('')} hitSlop={8}>
              <Text style={[st.clear, { color: colors.t3 }]}>✕</Text>
            </Pressable>
          )}
        </View>
      </View>

      <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
        <Segmented options={MK_OPTIONS} value={mk} onChange={setMk} />
      </View>

      <FlatList
        data={results}
        keyExtractor={(item) => item}
        style={st.list}
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          <View style={st.empty}>
            <Text style={[st.emptyText, { color: colors.t3, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
              未找到匹配的股票
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const q = QUOTES[item];
          const change = q.p - q.prev;
          const pct = (change / q.prev) * 100;
          const dir = direction(change);
          const c = dir === 'up' ? up : dir === 'down' ? down : colors.t3;
          const watched = watchlist.includes(item);

          return (
            <Pressable
              onPress={() => navigation.navigate('Detail', { code: item })}
              style={({ pressed }) => [
                st.row,
                { backgroundColor: colors.card, borderBottomColor: colors.line },
                pressed && { opacity: 0.7 },
              ]}
            >
              <View style={st.rowName}>
                <Text style={[st.rowTitle, { color: colors.t1, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
                  {q.name}
                </Text>
                <Text style={[st.rowCode, { color: colors.t3, fontSize: FONT_SIZE.caption * fontScale }]}>
                  {q.mkt} {q.code}
                </Text>
              </View>
              <Text
                style={[
                  st.rowPrice,
                  { color: c, fontSize: FONT_SIZE.bodyLg * fontScale, fontVariant: ['tabular-nums'] },
                ]}
              >
                {fx(q.p, q.d)}
              </Text>
              <Text
                style={[
                  st.rowPct,
                  { color: c, fontSize: FONT_SIZE.bodyLg * fontScale, fontVariant: ['tabular-nums'] },
                ]}
              >
                {fmtPercent(pct)}
              </Text>
              <Pressable
                onPress={() => toggleWatch(item)}
                hitSlop={8}
                style={[st.addBtn, { borderColor: watched ? colors.line : colors.ac }]}
              >
                <Text style={{ color: watched ? colors.t3 : colors.ac }}>{watched ? '✓' : '+'}</Text>
              </Pressable>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  searchBar: { paddingHorizontal: 16, paddingVertical: 10 },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 20,
    paddingHorizontal: 14,
    height: 38,
  },
  input: { flex: 1, padding: 0 },
  clear: { fontSize: 14 },
  list: { flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowName: { flex: 1 },
  rowTitle: { fontWeight: '500' },
  rowCode: { marginTop: 3 },
  rowPrice: { width: 80, textAlign: 'right', fontWeight: '600' },
  rowPct: { width: 72, textAlign: 'right' },
  addBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 12,
  },
  empty: { alignItems: 'center', paddingVertical: 60 },
  emptyText: {},
});
