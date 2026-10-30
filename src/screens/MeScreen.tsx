import React from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { FONT_SIZE, THEME_NAMES, THEME_LABELS } from '../theme/tokens';
import { Block } from '../components/ui';
import { useAppStore } from '../store/useAppStore';
import { Palette, Mail } from '../icons/generated';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/** 功能宫格 */
const GRID = [
  { label: '我的资金', icon: '资' },
  { label: '账户中心', icon: '户' },
  { label: '资金存入', icon: '存' },
  { label: '资金提取', icon: '提' },
  { label: '资金转换', icon: '转' },
  { label: '活动中心', icon: '活' },
  { label: '我的订单', icon: '单' },
  { label: '在线客服', icon: '客' },
];

export function MeScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, name: themeName, setTheme, up } = useTheme();

  const user = useAppStore((s) => s.user);
  const account = useAppStore((s) => s.account);
  const orders = useAppStore((s) => s.orders);

  const displayName = user.logged ? `${user.org || '8888'} · ${user.phone || 'qq'}` : '未登录';

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
        showsVerticalScrollIndicator={false}
      >
        {/* 头部 */}
        <View style={[st.meHd, { backgroundColor: colors.card }]}>
          <View style={{ paddingTop: insets.top + 6 }}>
            <View style={st.meTopRow}>
              <View />
              <View style={st.headerIcons}>
                <Pressable onPress={() => navigation.navigate('Settings')} hitSlop={8}>
                  <Palette size={24} color={colors.t1} />
                </Pressable>
                <Pressable onPress={() => navigation.navigate('Messages')} hitSlop={8}>
                  <Mail size={24} color={colors.t1} />
                </Pressable>
              </View>
            </View>

            <Pressable
              onPress={() => navigation.navigate('Settings')}
              style={st.meUser}
            >
              <View style={[st.avatar, { backgroundColor: colors.tint }]}>
                <Text style={[st.avatarText, { color: colors.ac, fontSize: 24 }]}>
                  {user.logged ? 'Q' : '?'}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[st.meName, { color: colors.t1, fontSize: FONT_SIZE.titleLg * fontScale }]}>
                  {displayName}
                </Text>
                <Text style={[st.meSub, { color: colors.t3, fontSize: FONT_SIZE.body * fontScale }]}>
                  {account.opened ? '已开户 · 综合账户' : user.logged ? '未开户' : '登录后同步持仓与订单'}
                </Text>
              </View>
            </Pressable>
          </View>
        </View>

        {/* 功能宫格 */}
        <Block>
          <View style={st.grid}>
            {GRID.map((item) => (
              <Pressable
                key={item.label}
                onPress={() => navigation.navigate('Feature', { name: item.label })}
                style={({ pressed }) => [st.gridItem, pressed && { opacity: 0.6 }]}
              >
                <View style={[st.gridIcon, { backgroundColor: colors.tint }]}>
                  <Text style={[st.gridIconText, { color: colors.ac, fontWeight: '700' }]}>{item.icon}</Text>
                </View>
                <Text
                  style={[st.gridLabel, { color: colors.t1, fontSize: FONT_SIZE.body * fontScale }]}
                >
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </Block>

        {/* 主题风格 */}
        <Block>
          <View style={st.themeHd}>
            <Text style={[st.themeTitle, { color: colors.t1, fontSize: FONT_SIZE.title * fontScale }]}>
              主题风格
            </Text>
            <Text style={[st.themeSub, { color: colors.t3, fontSize: FONT_SIZE.caption * fontScale }]}>
              头部调色板图标可快速切换
            </Text>
          </View>
          <View style={st.themeRow}>
            {THEME_NAMES.map((t) => {
              const active = t === themeName;
              return (
                <Pressable
                  key={t}
                  onPress={() => setTheme(t)}
                  style={({ pressed }) => [st.themeItem, pressed && { opacity: 0.6 }]}
                >
                  <View
                    style={[
                      st.themeSwatch,
                      {
                        borderColor: active ? colors.ac : 'transparent',
                        borderWidth: active ? 2 : 0,
                      },
                    ]}
                  >
                    <View style={[st.themeSwatchFill, { backgroundColor: themeSwatch(t) }]} />
                  </View>
                  <Text
                    style={[
                      st.themeLabel,
                      { color: active ? colors.ac : colors.t3, fontSize: FONT_SIZE.caption * fontScale },
                    ]}
                  >
                    {THEME_LABELS[t]}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Block>

        {/* 菜单 */}
        <Block>
          {[
            { label: '开户进度', value: account.opened ? '已完成' : '未完成' },
            { label: '我的订单', value: `${orders.length} 笔` },
            { label: '帮助中心', value: undefined },
            { label: '关于华盛通', value: 'v1.0.0' },
          ].map((m) => (
            <Pressable
              key={m.label}
              onPress={() => navigation.navigate('Feature', { name: m.label })}
              style={({ pressed }) => [
                st.menuItem,
                { borderBottomColor: colors.line },
                pressed && { opacity: 0.7 },
              ]}
            >
              <Text style={[st.menuLabel, { color: colors.t1, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
                {m.label}
              </Text>
              <Text style={[st.menuValue, { color: colors.t3, fontSize: FONT_SIZE.body * fontScale }]}>
                {m.value ?? ''}
              </Text>
            </Pressable>
          ))}
        </Block>

        {/* 退出登录 */}
        {user.logged && (
          <Block>
            <Pressable
              onPress={() => navigation.navigate('Feature', { name: '退出登录' })}
              style={({ pressed }) => [st.logout, pressed && { opacity: 0.6 }]}
            >
              <Text style={[st.logoutText, { color: up, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
                退出登录
              </Text>
            </Pressable>
          </Block>
        )}
      </ScrollView>
    </View>
  );
}

/** 主题色板预览色 */
function themeSwatch(t: string): string {
  switch (t) {
    case 'white':
      return '#FFFFFF';
    case 'gray':
      return '#DDE2E9';
    case 'gold':
      return '#A87A2A';
    case 'dark':
      return '#10306A';
    case 'platinum':
      return '#D9D1C0';
    default:
      return '#F3F4F6';
  }
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
  meHd: { paddingBottom: 16 },
  meTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingHorizontal: 16,
  },
  headerIcons: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  meUser: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, marginTop: 8 },
  avatar: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontWeight: '700' },
  meName: { fontWeight: '600' },
  meSub: { marginTop: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 6, paddingVertical: 14 },
  gridItem: { width: '25%', alignItems: 'center', paddingVertical: 8, gap: 6 },
  gridIcon: { width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  gridIconText: { fontSize: 16 },
  gridLabel: { textAlign: 'center' },
  themeHd: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8 },
  themeTitle: { fontWeight: '600' },
  themeSub: { marginTop: 3 },
  themeRow: { flexDirection: 'row', paddingHorizontal: 10, paddingBottom: 14 },
  themeItem: { flex: 1, alignItems: 'center', gap: 6 },
  themeSwatch: {
    width: 44,
    height: 44,
    borderRadius: 22,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  themeSwatchFill: { width: '100%', height: '100%' },
  themeLabel: {},
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  menuLabel: {},
  menuValue: {},
  logout: { alignItems: 'center', paddingVertical: 14 },
  logoutText: {},
});
