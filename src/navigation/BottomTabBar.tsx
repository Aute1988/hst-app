import React from 'react';
import { View, Pressable, Text, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import { FONT_SIZE } from '../theme/tokens';
import {
  市场_选中,
  市场_未选中,
  自选_选中,
  自选_未选中,
  开户_选中,
  开户_未选中,
  动态_选中,
  动态_未选中,
  我的_选中,
  我的_未选中,
} from '../icons/generated';
import type { MainTabKey } from './routes';

interface Props {
  active: MainTabKey;
  onChange: (key: MainTabKey) => void;
  /** 已开户时第 3 个 Tab 显示为「资产」 */
  opened?: boolean;
}

export function BottomTabBar({ active, onChange, opened = false }: Props) {
  const insets = useSafeAreaInsets();
  const { colors, fontScale, isDark } = useTheme();

  const tabs: { key: MainTabKey; label: string; on: React.ComponentType<any>; off: React.ComponentType<any> }[] = [
    { key: 'market', label: '市场', on: 市场_选中, off: 市场_未选中 },
    { key: 'watch', label: '自选', on: 自选_选中, off: 自选_未选中 },
    { key: 'open', label: opened ? '资产' : '交易', on: 开户_选中, off: 开户_未选中 },
    { key: 'news', label: '动态', on: 动态_选中, off: 动态_未选中 },
    { key: 'me', label: '我的', on: 我的_选中, off: 我的_未选中 },
  ];

  return (
    <View
      style={[
        st.bar,
        {
          backgroundColor: isDark ? 'rgba(15,23,41,0.96)' : colors.card,
          borderTopColor: isDark ? 'rgba(255,255,255,0.06)' : colors.line,
          paddingBottom: insets.bottom,
        },
      ]}
    >
      {tabs.map((t) => {
        const isActive = t.key === active;
        const Icon = isActive ? t.on : t.off;
        const tint = isActive ? colors.ac : isDark ? '#6B7891' : '#8A93A3';
        return (
          <Pressable
            key={t.key}
            onPress={() => onChange(t.key)}
            style={st.item}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
          >
            <Icon size={26} color={tint} />
            <Text
              style={[
                st.label,
                {
                  color: tint,
                  fontSize: FONT_SIZE.caption * fontScale,
                  fontWeight: isActive ? '600' : '400',
                },
              ]}
            >
              {t.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 6,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingVertical: 2,
  },
  label: {},
});
