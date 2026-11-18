import React, { useEffect } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { FONT_SIZE } from '../theme/tokens';
import { NavBar, Block, SectionHeader, Button } from '../components/ui';
import { useAppStore } from '../store/useAppStore';
import { clearTokens } from '../hooks/useSession';
import { FEATURE_ROUTES } from '../navigation/featureRoutes';
import * as api from '../api';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Rt = RouteProp<RootStackParamList, 'Feature'>;

/**
 * 通用二级功能页。
 * 当前阶段以占位骨架呈现，具体功能按 PRD 分期实现。
 */
export function FeatureScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Rt>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale } = useTheme();
  const name = route.params.name;

  const user = useAppStore((s) => s.user);
  const logout = useAppStore((s) => s.logout);

  /** 需要登录的功能 */
  const needLogin = ['资金存入', '资金提取', '资金转换', '我的订单', '账户中心', '我的资金', '我的资产'];

  /** 已独立实现的功能页 → 跳转到对应路由 */
  const DEDICATED = FEATURE_ROUTES;

  const handleAction = () => {
    switch (name) {
      case '登录':
      case '注册':
        navigation.navigate('Auth');
        break;
      case '退出登录':
        /**
         * ⚠️ **2026-11-14 P0 修复** —— 与「我的 / 设置」页保持一致：
         *   服务端注销 + 清 `AsyncStorage` token + 清本地 store。
         */
        void (async () => {
          try {
            await api.auth.logout();
          } catch {
            /* 后端不可用 ⇒ 仍清本地 */
          }
          await clearTokens();
          logout();
          navigation.goBack();
        })();
        break;
      case '开户':
        navigation.navigate('OpenAccount');
        break;
      default:
        break;
    }
  };

  const actionLabel =
    name === '退出登录'
      ? '确认退出'
      : name === '登录' || name === '注册'
        ? '登录 / 注册'
        : name === '开户'
          ? '去开户'
          : '';

  /** 已独立实现的功能页：进入即跳转 */
  useEffect(() => {
    const target = DEDICATED[name];
    if (target) {
      // 目标路由参数均为 undefined，此处统一按字符串重定向
      const nav = navigation as unknown as { replace: (route: string) => void };
      nav.replace(target);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title={name} onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
        showsVerticalScrollIndicator={false}
      >
        {needLogin.includes(name) && !user.logged ? (
          <Block>
            <View style={st.hintBox}>
              <Text style={[st.hintText, { color: colors.t3, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
                登录后即可使用{name}
              </Text>
              <Button label="去登录" onPress={handleAction} style={{ paddingHorizontal: 32 }} />
            </View>
          </Block>
        ) : (
          <Block>
            <SectionHeader title={name} />
            <View style={st.placeholder}>
              <Text
                style={[st.placeholderText, { color: colors.t3, fontSize: FONT_SIZE.bodyLg * fontScale }]}
              >
                {name}功能开发中
              </Text>
              <Text
                style={[st.placeholderSub, { color: colors.t3, fontSize: FONT_SIZE.caption * fontScale }]}
              >
                依据 PRD 第一阶段 / 第二阶段排期实现
              </Text>
            </View>
          </Block>
        )}

        {actionLabel ? (
          <Block>
            <Button
              label={actionLabel}
              onPress={handleAction}
              variant={name === '退出登录' ? 'outline' : 'solid'}
              style={{ marginHorizontal: 16, marginTop: 8 }}
            />
          </Block>
        ) : null}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
  hintBox: { padding: 24, alignItems: 'center', gap: 14 },
  hintText: { textAlign: 'center' },
  placeholder: { alignItems: 'center', paddingVertical: 60, gap: 8 },
  placeholderText: {},
  placeholderSub: {},
});
