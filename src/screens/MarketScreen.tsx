import React, { useState, useMemo, useCallback } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, RefreshControl } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { FONT_SIZE } from '../theme/tokens';
import { Header, Block, SectionHeader, TabBar } from '../components/ui';
import { IndexCard, StockRow, Ticker, DistributionChart, SectorRow } from '../components/market';
import { MK_IDX, DISTRIBUTION, SECTORS, HOT_STOCKS } from '../data/quotes';import { useAppStore } from '../store/useAppStore';
import { Palette, Search, Mail, 新股IPO, 资金流向, 资金转换, 在线客服 } from '../icons/generated';
import type { RootStackParamList } from '../navigation/routes';
import type { MarketKey } from '../types/market';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const MARKET_TABS = ['A股', '港股', '美股'];

const LABEL_TO_MKT: Record<string, MarketKey> = {
  A股: 'CN',
  港股: 'HK',
  美股: 'US',
};

/** 各市场功能宫格 */
const GRIDS: Record<MarketKey, { label: string; icon: React.ReactNode }[]> = {
  CN: [
    { label: '新股IPO', icon: <新股IPO size={32} /> },
    { label: '战略配售', icon: <资金转换 size={32} /> },
    { label: '大宗交易', icon: <资金流向 size={32} /> },
    { label: '融资融券', icon: <在线客服 size={32} /> },
    { label: '交易大厅', icon: <资金转换 size={32} /> },
    { label: '资金流向', icon: <资金流向 size={32} /> },
    { label: '资金转换', icon: <资金转换 size={32} /> },
    { label: '在线客服', icon: <在线客服 size={32} /> },
  ],
  HK: [
    { label: '新股IPO', icon: <新股IPO size={32} /> },
    { label: '资金流向', icon: <资金流向 size={32} /> },
    { label: '资金转换', icon: <资金转换 size={32} /> },
    { label: '在线客服', icon: <在线客服 size={32} /> },
  ],
  US: [
    { label: '盘前盘后榜', icon: <资金流向 size={32} /> },
    { label: '资金流向', icon: <资金流向 size={32} /> },
    { label: '资金转换', icon: <资金转换 size={32} /> },
    { label: '在线客服', icon: <在线客服 size={32} /> },
  ],
};

export function MarketScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, cycleTheme } = useTheme();
  const [tab, setTab] = useState('A股');
  const [refreshing, setRefreshing] = useState(false);

  const watchlist = useAppStore((s) => s.watchlist);
  const toggleWatch = useAppStore((s) => s.toggleWatch);

  const mkt = LABEL_TO_MKT[tab];
  const idxCodes = MK_IDX[mkt];

  const tickerCodes = useMemo(
    () => [...MK_IDX.CN, ...MK_IDX.HK, ...MK_IDX.US],
    [],
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    setTimeout(() => setRefreshing(false), 600);
  }, []);

  const openDetail = useCallback(
    (code: string) => navigation.navigate('Detail', { code }),
    [navigation],
  );

  const openFeature = useCallback(
    (name: string) => navigation.navigate('Feature', { name }),
    [navigation],
  );

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top }}>
        <Header
          title="市场"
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
        <TabBar tabs={MARKET_TABS} value={tab} onChange={setTab} />
        <Ticker codes={tickerCodes} />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.ac} />
        }
      >
        {/* 指数卡 + 功能宫格 */}
        <Block style={st.blockNoMargin}>
          <View style={st.sectionHeaderRow}>
            <SectionHeader title={tab} />
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={st.icardsScroll}
          >
            {idxCodes.map((code) => (
              <IndexCard key={code} code={code} onPress={() => openDetail(code)} />
            ))}
          </ScrollView>

          <View style={st.grid}>
            {GRIDS[mkt].map((item, i) => (
              <Pressable
                key={`${item.label}-${i}`}
                style={({ pressed }) => [st.gridItem, pressed && { opacity: 0.6 }]}
                onPress={() =>
                  item.label === '新股IPO'
                    ? navigation.navigate('Ipo')
                    : openFeature(item.label)
                }
              >
                <View style={[st.gridIcon, { backgroundColor: colors.tint }]}>{item.icon}</View>
                <Text
                  style={[st.gridLabel, { color: colors.t1, fontSize: FONT_SIZE.body * fontScale }]}
                >
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </Block>

        {/* 市场涨跌分布 */}
        <Block>
          <SectionHeader title="市场涨跌分布" />
          <DistributionChart items={DISTRIBUTION[mkt]} />
        </Block>

        {/* 行业板块 */}
        <Block>
          <SectionHeader title="行业板块" extra="›" onPressExtra={() => openFeature('行业板块')} />
          <View style={st.sectors}>
            {SECTORS[mkt].map((sector) => (
              <SectorRow key={sector.name} {...sector} />
            ))}
          </View>
        </Block>

        {/* 热门股票 */}
        <Block>
          <SectionHeader title={`热门${tab}`} extra="点击 + 加入自选" />
          {HOT_STOCKS[mkt].map((code) => (
            <StockRow
              key={code}
              code={code}
              onPress={() => openDetail(code)}
              showAdd
              watched={watchlist.includes(code)}
              onAddWatch={() => toggleWatch(code)}
            />
          ))}
        </Block>

        {/* 指数一览 */}
        <Block>
          <SectionHeader title="指数行情" />
          {idxCodes.map((code) => (
            <StockRow key={code} code={code} onPress={() => openDetail(code)} />
          ))}
        </Block>
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: {
    flex: 1,
  },
  headerIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
  },
  scroll: {
    flex: 1,
  },
  blockNoMargin: {
    marginTop: 8,
  },
  sectionHeaderRow: {
    paddingRight: 16,
  },
  icardsScroll: {
    paddingHorizontal: 12,
    paddingBottom: 10,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 6,
    paddingBottom: 14,
  },
  gridItem: {
    width: '25%',
    alignItems: 'center',
    paddingVertical: 8,
    gap: 6,
  },
  gridIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridLabel: {
    textAlign: 'center',
  },
  sectors: {
    flexDirection: 'row',
    paddingVertical: 4,
    paddingBottom: 16,
  },
});
