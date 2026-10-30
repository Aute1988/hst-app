import React, { useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { FONT_SIZE } from '../theme/tokens';
import { NavBar, Segmented } from '../components/ui';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

type Tab = 'trade' | 'system' | 'activity';

const TABS = [
  { label: '交易', value: 'trade' as const },
  { label: '系统', value: 'system' as const },
  { label: '活动', value: 'activity' as const },
];

interface Msg {
  id: string;
  tab: Tab;
  title: string;
  body: string;
  time: string;
  unread: boolean;
}

const MESSAGES: Msg[] = [
  {
    id: 'm1',
    tab: 'trade',
    title: '订单审核通过',
    body: '您的 A股 限价买单已审核通过，当前状态：待成交。',
    time: '今天 10:24',
    unread: true,
  },
  {
    id: 'm2',
    tab: 'trade',
    title: '订单已成交',
    body: '贵州茅台（600519）买入 10 股已成交，成交价 1458.00。',
    time: '今天 09:58',
    unread: true,
  },
  {
    id: 'm3',
    tab: 'system',
    title: '风险测评即将到期',
    body: '您的风险测评有效期剩余 30 天，请及时重新测评。',
    time: '昨天 16:20',
    unread: false,
  },
  {
    id: 'm4',
    tab: 'activity',
    title: '入金送股活动',
    body: '首次入金满 1 万港元即可领取腾讯 1 股，活动进行中。',
    time: '10-28 12:00',
    unread: false,
  },
];

export function MessagesScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale } = useTheme();
  const [tab, setTab] = useState<Tab>('trade');
  const [read, setRead] = useState<string[]>([]);

  const list = MESSAGES.filter((m) => m.tab === tab);
  const unreadCount = MESSAGES.filter((m) => m.unread && !read.includes(m.id)).length;

  const markAll = () => setRead(MESSAGES.map((m) => m.id));

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top }}>
        <NavBar
          title="消息中心"
          onBack={() => navigation.goBack()}
          right={
            unreadCount > 0 ? (
              <Pressable onPress={markAll} hitSlop={8}>
                <Text style={[st.markAll, { color: colors.ac, fontSize: FONT_SIZE.body * fontScale }]}>
                  全部已读
                </Text>
              </Pressable>
            ) : undefined
          }
        />
      </View>

      <View style={{ paddingHorizontal: 16, paddingVertical: 8 }}>
        <Segmented options={TABS} value={tab} onChange={setTab} />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
        showsVerticalScrollIndicator={false}
      >
        {list.length === 0 ? (
          <View style={st.empty}>
            <Text style={{ color: colors.t3, fontSize: FONT_SIZE.bodyLg * fontScale }}>暂无消息</Text>
          </View>
        ) : (
          list.map((m) => {
            const unread = m.unread && !read.includes(m.id);
            return (
              <Pressable
                key={m.id}
                onPress={() => setRead((r) => [...r, m.id])}
                style={({ pressed }) => [
                  st.msgItem,
                  { backgroundColor: colors.card, borderBottomColor: colors.line },
                  pressed && { opacity: 0.7 },
                ]}
              >
                <View style={st.msgTop}>
                  <View style={st.msgTitleWrap}>
                    {unread && <View style={[st.unreadDot, { backgroundColor: colors.ac }]} />}
                    <Text
                      style={[
                        st.msgTitle,
                        { color: colors.t1, fontSize: FONT_SIZE.bodyLg * fontScale },
                      ]}
                    >
                      {m.title}
                    </Text>
                  </View>
                  <Text style={[st.msgTime, { color: colors.t3, fontSize: FONT_SIZE.caption * fontScale }]}>
                    {m.time}
                  </Text>
                </View>
                <Text style={[st.msgBody, { color: colors.t2, fontSize: FONT_SIZE.body * fontScale }]}>
                  {m.body}
                </Text>
              </Pressable>
            );
          })
        )}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
  markAll: { fontWeight: '500' },
  msgItem: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  msgTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  msgTitleWrap: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  unreadDot: { width: 7, height: 7, borderRadius: 4 },
  msgTitle: { fontWeight: '600', flexShrink: 1 },
  msgTime: {},
  msgBody: { marginTop: 6, lineHeight: 20 },
  empty: { alignItems: 'center', paddingVertical: 60 },
});
