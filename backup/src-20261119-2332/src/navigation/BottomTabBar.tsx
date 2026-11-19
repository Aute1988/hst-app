/**
 * 悬浮底部导航栏 —— 对应原型
 *   组件/导航/04_底部导航（未开户）.html
 *   组件/导航/41_底部导航（已开户）.html
 *
 * 原型样式要点（components.css）：
 *   .tabbar  悬浮胶囊：margin:0 10px 8px; border-radius:20px; 毛玻璃白底
 *   .tb      5 等分，图标 25px，文字 10.5px
 *   .tb.on   文字取主题色，顶部 16x2 圆角发光指示条
 */
import React from 'react';
import { View, Pressable, Text, StyleSheet } from 'react-native';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import { elevatedShadowCss, glowShadowCss } from '../theme/shadows';
import {
  市场_选中,
  市场_未选中,
  自选_选中,
  自选_未选中,
  开户_选中,
  开户_未选中,
  资产_选中,
  资产_未选中,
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

  const tabs: {
    key: MainTabKey;
    label: string;
    on: React.ComponentType<any>;
    off: React.ComponentType<any>;
  }[] = [
    { key: 'market', label: '市场', on: 市场_选中, off: 市场_未选中 },
    { key: 'watch', label: '自选', on: 自选_选中, off: 自选_未选中 },
    {
      key: 'open',
      label: opened ? '资产' : '开户',
      on: opened ? 资产_选中 : 开户_选中,
      off: opened ? 资产_未选中 : 开户_未选中,
    },
    { key: 'news', label: '动态', on: 动态_选中, off: 动态_未选中 },
    { key: 'me', label: '我的', on: 我的_选中, off: 我的_未选中 },
  ];

  return (
    <View style={[st.outer, { paddingBottom: insets.bottom + 8 }]}>
      {/**
       * 原型 `样式/components.css` L569：
       *   `.tabbar{ ... backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
       *             background: rgba(255,255,255,.92) }`
       * 暗夜主题 L?：`.tabbar{ background: rgba(15,23,41,.92) }`
       *
       * RN 无 `backdrop-filter` → 用 `expo-blur` 的 `BlurView`（0.4.2 等价实现，P3 不豁免）。
       * 数值层继续用与原型一致的半透明白 / 暗夜底色。
       */}
      <BlurView
        intensity={12}
        tint={isDark ? 'dark' : 'light'}
        style={[
          st.bar,
          {
            backgroundColor: isDark ? 'rgba(15,23,41,0.92)' : 'rgba(255,255,255,0.92)',
            borderColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.7)',
            /**
             * ⚠️ **必须用 `boxShadow`** —— legacy `shadow*` + `elevation`
             *    在 Android 上会渲染成系统黑色阴影（用户实测反馈）。
             */
            boxShadow: elevatedShadowCss(isDark),
            overflow: 'hidden',
          },
        ]}
      >
        {tabs.map((t) => {
          const isActive = t.key === active;
          const Icon = isActive ? t.on : t.off;
          /**
           * 文字色 —— 原型：
           *   L255 `.tb{ ... color:#888 }`
           *   L438 `.tb.on{ color:var(--ac) }`
           *   L451 `#app[data-theme=dark] .tb{ color:#6B7891 }`
           */
          const tint = isActive ? colors.ac : isDark ? '#6B7891' : '#888888';
          /**
           * 图标色 —— 原型（与文字色**不同**）：
           *   未选中：`.tb svg` 内填充写死 `#CFCFD4`（浅色），
           *          暗夜主题 `#app[data-theme=dark] .tb:not(.on) [fill="#CFCFD4"]{fill:#2A3856}`
           *          → `#2A3856`（components.css L33311）
           *   选中  ：`.tb.on [fill="#2A2A2E"]{fill:var(--ac)}`（components.css L32067）
           *          → 主题强调色；且 `.tb.on svg{filter:drop-shadow(0 3px 6px var(--glow))}`
           *
           * ⚠️ 之前未选中图标复用了文字色 `#888` → 与原型明显不符，已修正。
           */
          const iconTint = isActive ? colors.ac : isDark ? '#2A3856' : '#CFCFD4';
          return (
            <Pressable
              key={t.key}
              onPress={() => onChange(t.key)}
              style={st.item}
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
            >
              {/* 原型 `.tb.on:before` —— 顶部 16×2 发光指示条 */}
              {isActive ? (
                <View
                  style={[
                    st.indicator,
                    {
                      backgroundColor: colors.ac,
                      /**
                       * ⚠️ **必须用 `boxShadow`** —— legacy `shadow*` 在 Android 上不生效
                       *    （`shadowColor` 被忽略），会渲染成**黑色**阴影。
                       */
                      boxShadow: glowShadowCss(colors.ac2, 0, 6),
                    },
                  ]}
                />
              ) : null}
              <Icon size={25} color={iconTint} />
              <Text
                style={[
                  st.label,
                  {
                    color: tint,
                    fontSize: 10.5 * fontScale,
                    fontWeight: isActive ? '500' : '400',
                  },
                ]}
              >
                {t.label}
              </Text>
            </Pressable>
          );
        })}
      </BlurView>
    </View>
  );
}

const st = StyleSheet.create({
  outer: {
    paddingHorizontal: 10,
    backgroundColor: 'transparent',
  },
  bar: {
    flexDirection: 'row',
    height: 58,
    borderRadius: 20,
    borderWidth: 1,
    /**
     * ⚠️ **不要**用 legacy `shadow*` / `elevation` ——
     *    Android 上 `elevation` 会渲染成系统黑色阴影（用户实测反馈）。
     *    阴影由调用方注入 `boxShadow: elevatedShadowCss(isDark)`。
     */
  },
  item: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  indicator: {
    position: 'absolute',
    top: 4,
    width: 16,
    height: 2,
    borderRadius: 2,
    shadowOpacity: 1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
  },
  label: {},
});
