import React, { useState, useMemo } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { FONT_SIZE } from '../theme/tokens';
import { Header, Block, SectionHeader, TabBar, EmptyState } from '../components/ui';
import { StockRow, Ticker, IndexCard } from '../components/market';
import { MK_IDX, QUOTES } from '../data/quotes';
import { useAppStore } from '../store/useAppStore';
import { Palette, Search, Mail, 自选空状态 } from '../icons/generated';
import type { RootStackParamList } from '../navigation/routes';
import type { MarketKey } from '../types/market';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const TABS = ['全部', 'A股', '港股', '美股'];
const LABEL_TO_MKT: Record<string, MarketKey | undefined> = {
  A股: 'CN',
  港股: 'HK',
  美股: 'US',
};

export function WatchScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, cycleTheme } = useTheme();
  const [tab, setTab] = useState('全部');

  const watchlist = useAppStore((s) => s.watchlist);
  const logged = useAppStore((s) => s.user.logged);

  const tickerCodes = useMemo(
    () => [...MK_IDX.CN, ...MK_IDX.HK, ...MK_IDX.US],
    [],
  );

  /** 过滤自选股 */
  const visible = useMemo(() => {
    const mkt = LABEL_TO_MKT[tab];
    const list = mkt
      ? watchlist.filter((c) => QUOTES[c] && QUOTES[c].mkt === mkt)
      : watchlist.filter((c) => QUOTES[c]);
    return list;
  }, [watchlist, tab]);

  /** "全部"按 A股 → 港股 → 美股 分组 */
  const groups = useMemo(() => {
    if (tab !== '全部') return [{ title: tab, codes: visible }];
    return (['CN', 'HK', 'US'] as MarketKey[])
      .map((m) => ({
        title: m === 'CN' ? 'A股' : m === 'HK' ? '港股' : '美股',
        codes: visible.filter((c) => QUOTES[c]?.mkt === m),
      }))
      .filter((g) => g.codes.length > 0);
  }, [visible, tab]);

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top }}>
        <Header
          title="自选"
          right={
            <View style={st.headerIcons}>
              <Pressable onPress={cycleTheme} hitSlop={8}>
                <Palette size={24} color={colors.t1} />
              </Pressable>
              <Pressable onPress={() => navigation.navigate('Search')} hitSlop={8}>
                <Search size={24} color={colors.t1} />
              </Pressable>
              <Pressable onPress={() => navigation.navigate('Messages')} hitSlop={8}>
                <Mail size={24} color={colors.t1} />
              </Pressable>
            </View>
          }
        />
        <TabBar tabs={TABS} value={tab} onChange={setTab} />
        <Ticker codes={tickerCodes} />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
        showsVerticalScrollIndicator={false}
      >
        {!logged && (
          <Block style={st.loginBar}>
            <Text style={[st.loginText, { color: colors.t1, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
              登录后同步自选股到云端
            </Text>
            <Pressable
              onPress={() => navigation.navigate('Feature', { name: '登录' })}
              style={[st.loginBtn, { backgroundColor: colors.ac }]}
            >
              <Text style={[st.loginBtnText, { color: colors.card, fontSize: FONT_SIZE.caption * fontScale }]}>
                登录
              </Text>
            </Pressable>
          </Block>
        )}

        {/* 指数概览 */}
        <Block>
          <SectionHeader title="指数" />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={st.icardsScroll}
          >
            {[...MK_IDX.CN, ...MK_IDX.HK, ...MK_IDX.US].slice(0, 6).map((code) => (
              <IndexCard
                key={code}
                code={code}
                onPress={() => navigation.navigate('Detail', { code })}
              />
            ))}
          </ScrollView>
        </Block>

        {/* 自选列表 */}
        {visible.length === 0 ? (
          <EmptyState
            text="暂无自选股"
            action="添加自选"
            onAction={() => navigation.navigate('Search')}
          />
        ) : (
          groups.map((group) => (
            <Block key={group.title}>
              <SectionHeader title={group.title} extra={`${group.codes.length} 只`} />
              {group.codes.map((code) => (
                <StockRow
                  key={code}
                  code={code}
                  onPress={() => navigation.navigate('Detail', { code })}
                />
              ))}
            </Block>
          ))
        )}

        {visible.length === 0 && (
          <View style={st.illWrap}>
            <自选空状态 size={120} />
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  headerIcons: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  scroll: { flex: 1 },
  loginBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  loginText: { fontSize: FONT_SIZE.bodyLg },
  loginBtn: {
    paddingHorizontal: 18,
    paddingVertical: 6,
    borderRadius: 18,
  },
  loginBtnText: { fontWeight: '500' },
  icardsScroll: { paddingHorizontal: 12, paddingBottom: 10 },
  illWrap: { alignItems: 'center', paddingVertical: 20 },
});
