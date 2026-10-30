import React, { useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { FONT_SIZE, THEME_NAMES, THEME_LABELS } from '../theme/tokens';
import { NavBar, Block, SectionHeader, Segmented } from '../components/ui';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const RISE_FALL_OPTIONS = [
  { label: '红涨绿跌', value: 'redUp' as const },
  { label: '绿涨红跌', value: 'greenUp' as const },
];

const FONT_OPTIONS = [
  { label: '小', value: 'small' as const },
  { label: '标准', value: 'normal' as const },
  { label: '大', value: 'large' as const },
];

export function SettingsScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const {
    colors,
    fontScale,
    name: themeName,
    setTheme,
    riseFall,
    setRiseFall,
    fontSizeLevel,
    setFontSizeLevel,
    up,
    down,
  } = useTheme();

  const [pushEnabled, setPushEnabled] = useState(true);

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top }}>
        <NavBar title="设置" onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
        showsVerticalScrollIndicator={false}
      >
        {/* 个人资料 */}
        <Block>
          <SectionHeader title="个人资料" />
          <Pressable style={[st.menuItem, { borderBottomColor: colors.line }]}>
            <Text style={[st.menuLabel, { color: colors.t1, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
              头像
            </Text>
            <View style={st.menuValueWrap}>
              <View style={[st.avatar, { backgroundColor: colors.tint }]}>
                <Text style={{ color: colors.ac, fontWeight: '700' }}>Q</Text>
              </View>
              <Text style={{ color: colors.t3 }}>›</Text>
            </View>
          </Pressable>
          <Pressable style={[st.menuItem, { borderBottomColor: colors.line }]}>
            <Text style={[st.menuLabel, { color: colors.t1, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
              昵称
            </Text>
            <Text style={[st.menuValue, { color: colors.t3, fontSize: FONT_SIZE.body * fontScale }]}>
              8888 · qq ›
            </Text>
          </Pressable>
          <Pressable style={st.menuItem}>
            <Text style={[st.menuLabel, { color: colors.t1, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
              登录密码
            </Text>
            <Text style={[st.menuValue, { color: colors.t3, fontSize: FONT_SIZE.body * fontScale }]}>
              修改 ›
            </Text>
          </Pressable>
        </Block>

        {/* 涨跌颜色 */}
        <Block>
          <SectionHeader title="涨跌颜色" />
          <View style={st.previewRow}>
            <View style={[st.previewBox, { backgroundColor: colors.tint }]}>
              <Text style={{ color: up, fontSize: FONT_SIZE.bodyLg * fontScale }}>+1.27%</Text>
              <Text style={{ color: down, fontSize: FONT_SIZE.bodyLg * fontScale }}>-0.52%</Text>
            </View>
            <Segmented
              options={RISE_FALL_OPTIONS}
              value={riseFall}
              onChange={setRiseFall}
            />
          </View>
        </Block>

        {/* 字体大小 */}
        <Block>
          <SectionHeader title="字体大小" />
          <View style={st.previewRow}>
            <View style={[st.previewBox, { backgroundColor: colors.tint }]}>
              <Text style={{ color: colors.t1, fontSize: FONT_SIZE.title * fontScale }}>示例文字</Text>
            </View>
            <Segmented
              options={FONT_OPTIONS}
              value={fontSizeLevel}
              onChange={setFontSizeLevel}
            />
          </View>
        </Block>

        {/* 主题风格 */}
        <Block>
          <SectionHeader title="主题风格" />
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
                      { borderColor: active ? colors.ac : 'transparent', borderWidth: active ? 2 : 0 },
                    ]}
                  >
                    <View style={[st.themeFill, { backgroundColor: themeColor(t) }]} />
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

        {/* 其他 */}
        <Block>
          <SectionHeader title="通用" />
          <Pressable style={[st.menuItem, { borderBottomColor: colors.line }]}>
            <Text style={[st.menuLabel, { color: colors.t1, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
              消息推送
            </Text>
            <Pressable
              onPress={() => setPushEnabled((v) => !v)}
              style={[
                st.switch,
                { backgroundColor: pushEnabled ? colors.ac : colors.line },
              ]}
            >
              <View
                style={[
                  st.switchKnob,
                  { backgroundColor: '#FFFFFF', alignSelf: pushEnabled ? 'flex-end' : 'flex-start' },
                ]}
              />
            </Pressable>
          </Pressable>
          <Pressable style={[st.menuItem, { borderBottomColor: colors.line }]}>
            <Text style={[st.menuLabel, { color: colors.t1, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
              清除缓存
            </Text>
            <Text style={[st.menuValue, { color: colors.t3, fontSize: FONT_SIZE.body * fontScale }]}>
              12.4 MB ›
            </Text>
          </Pressable>
          <Pressable style={st.menuItem}>
            <Text style={[st.menuLabel, { color: colors.t1, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
              关于华盛通
            </Text>
            <Text style={[st.menuValue, { color: colors.t3, fontSize: FONT_SIZE.body * fontScale }]}>
              v1.0.0 ›
            </Text>
          </Pressable>
        </Block>
      </ScrollView>
    </View>
  );
}

function themeColor(t: string): string {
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
  menuValueWrap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  previewBox: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 8,
  },
  themeRow: { flexDirection: 'row', paddingHorizontal: 10, paddingBottom: 16 },
  themeItem: { flex: 1, alignItems: 'center', gap: 6 },
  themeSwatch: {
    width: 44,
    height: 44,
    borderRadius: 22,
    overflow: 'hidden',
  },
  themeFill: { width: '100%', height: '100%' },
  themeLabel: {},
  switch: { width: 44, height: 26, borderRadius: 13, padding: 3, justifyContent: 'center' },
  switchKnob: { width: 20, height: 20, borderRadius: 10 },
});
