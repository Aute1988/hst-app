import React, { useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { FONT_SIZE } from '../theme/tokens';
import { Header, Block, SectionHeader, TabBar } from '../components/ui';
import { Palette, Search, Mail, 新股中心 } from '../icons/generated';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/** 资讯频道（已移除 7×24、快讯） */
const CHANNELS = ['要闻', '美股', '财报站', '港股', '新股'];

/** 市场头条 */
const HEADLINES = [
  '周末读物 | AI时代，104岁的可口可乐，股价为何创新高？',
  'ETF周报 | 三倍做空金矿股ETF飙涨28%！Coreweave债券沦为垃圾债，CORD周内劲升24%',
  '港股周报 | 宁德时代急泻两成！市值蒸发超1万亿元；段永平"放话"继续加仓泡泡玛特',
];

/** 新闻列表 */
const NEWS = [
  {
    title: '关税博弈VS选战诉求：特朗普将"官宣"大众赴美建厂，为中期选举造势',
    tag: '特朗普媒体科技集团',
    time: '今天 10:00',
    thumb: '政经',
    bg: ['#6FB6F2', '#2D73C7'],
  },
  {
    title: '冲突升级！胡塞武装对沙特发起多次袭击 目标直指能源设施和港口',
    tag: '南方沙特',
    time: '今天 09:04',
    thumb: '中东',
    bg: ['#7d8a6a', '#c26a2a'],
  },
  {
    title: '法国暂逃穆迪"降级关" 财政整顿仍面临政治阻力',
    tag: '穆迪',
    time: '今天 07:00',
    thumb: '欧洲',
    bg: ['#9fb3c8', '#55606e'],
  },
  {
    title: '环球下周看点：AI巨头财报密集揭晓 美联储议息或为利率定调',
    tag: '标普500指数',
    time: '今天 05:51',
    thumb: '美联储',
    bg: ['#3a3f4a', '#7b828f'],
  },
];

export function NewsScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, cycleTheme } = useTheme();
  const [channel, setChannel] = useState('要闻');

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top }}>
        <Header
          title="资讯"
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
        <TabBar tabs={CHANNELS} value={channel} onChange={setChannel} />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
        showsVerticalScrollIndicator={false}
      >
        {channel === '要闻' && (
          <>
            {/* 市场头条 */}
            <Block>
              <View style={st.headline}>
                <Text style={[st.headlineTitle, { color: colors.t1, fontSize: FONT_SIZE.headline * fontScale }]}>
                  市场<Text style={{ color: colors.ac }}>头</Text>条
                </Text>
                {HEADLINES.map((h, i) => (
                  <Pressable
                    key={i}
                    onPress={() => navigation.navigate('Feature', { name: '文章详情' })}
                    style={st.headlineItem}
                  >
                    <Text style={[st.headlineIndex, { color: colors.ac, fontSize: FONT_SIZE.body * fontScale }]}>
                      {i + 1}
                    </Text>
                    <Text
                      style={[
                        st.headlineText,
                        { color: colors.t1, fontSize: FONT_SIZE.bodyLg * fontScale },
                      ]}
                    >
                      {h}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </Block>

            {/* 新闻列表 */}
            <Block>
              {NEWS.map((n, i) => (
                <Pressable
                  key={i}
                  onPress={() => navigation.navigate('Feature', { name: '文章详情' })}
                  style={({ pressed }) => [
                    st.newsItem,
                    { borderBottomColor: colors.line },
                    pressed && { opacity: 0.7 },
                  ]}
                >
                  <View style={st.newsText}>
                    <Text
                      numberOfLines={2}
                      style={[st.newsTitle, { color: colors.t1, fontSize: FONT_SIZE.title * fontScale }]}
                    >
                      {n.title}
                    </Text>
                    <View style={st.newsMeta}>
                      <View style={[st.newsTag, { backgroundColor: colors.tint }]}>
                        <Text style={[st.newsTagText, { color: colors.t2, fontSize: FONT_SIZE.caption * fontScale }]}>
                          {n.tag}
                        </Text>
                      </View>
                      <Text style={[st.newsTime, { color: colors.t3, fontSize: FONT_SIZE.caption * fontScale }]}>
                        {n.time}
                      </Text>
                    </View>
                  </View>
                  <View style={[st.newsThumb, { backgroundColor: n.bg[0] }]}>
                    <Text style={[st.newsThumbText, { color: colors.card, fontSize: FONT_SIZE.title * fontScale }]}>
                      {n.thumb}
                    </Text>
                  </View>
                </Pressable>
              ))}
            </Block>
          </>
        )}

        {channel === '新股' && (
          <Block>
            <SectionHeader title="新股中心" />
            <Pressable
              onPress={() => navigation.navigate('Ipo')}
              style={({ pressed }) => [
                st.ipoEntry,
                { backgroundColor: colors.tint },
                pressed && { opacity: 0.8 },
              ]}
            >
              <新股中心 size={44} color={colors.ac} />
              <View style={{ flex: 1 }}>
                <Text style={[st.ipoEntryTitle, { color: colors.t1, fontSize: FONT_SIZE.title * fontScale }]}>
                  新股中心
                </Text>
                <Text style={[st.ipoEntrySub, { color: colors.t3, fontSize: FONT_SIZE.body * fontScale }]}>
                  A股 / 港股新股申购与我的申购
                </Text>
              </View>
              <Text style={[st.ipoEntryArrow, { color: colors.t3 }]}>›</Text>
            </Pressable>
          </Block>
        )}

        {channel !== '要闻' && channel !== '新股' && (
          <Block>
            <SectionHeader title={channel} />
            <View style={st.placeholder}>
              <Text style={[st.placeholderText, { color: colors.t3, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
                {channel}频道内容接入中
              </Text>
            </View>
          </Block>
        )}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  headerIcons: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  scroll: { flex: 1 },
  headline: { padding: 16 },
  headlineTitle: { fontWeight: '800', fontStyle: 'italic' },
  headlineItem: { flexDirection: 'row', gap: 10, marginTop: 14 },
  headlineIndex: { fontWeight: '800', fontStyle: 'italic', width: 12 },
  headlineText: { flex: 1, lineHeight: 24 },
  newsItem: {
    flexDirection: 'row',
    gap: 14,
    padding: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  newsText: { flex: 1, justifyContent: 'space-between' },
  newsTitle: { lineHeight: 25, fontWeight: '500' },
  newsMeta: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  newsTag: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 2 },
  newsTagText: {},
  newsTime: {},
  newsThumb: {
    width: 100,
    height: 68,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  newsThumbText: { fontWeight: '900' },
  ipoEntry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    margin: 16,
    padding: 16,
    borderRadius: 12,
  },
  ipoEntryTitle: { fontWeight: '600' },
  ipoEntrySub: { marginTop: 4 },
  ipoEntryArrow: { fontSize: 22 },
  placeholder: { alignItems: 'center', paddingVertical: 60 },
  placeholderText: {},
});
