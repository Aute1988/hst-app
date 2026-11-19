/**
 * 开户落地页 —— 对应原型 `组件/开户/19_开户落地页.html`
 *
 * 本页复用共享组件 `OpenAccountHero`（与原型 `.oa-hero` / `.oa-btn` /
 * `.oa-login` / `.cs` 1:1 对应），同时被「交易」Tab 未开户状态复用。
 */
import React from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { OpenAccountHero } from '../components/OpenAccountHero';
import { openCustomerService } from '../utils/customerService';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function OpenLandingScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  return (
    <View style={[st.root, { backgroundColor: colors.card }]}>
      {/**
       * ⚠️ 用户需求 4（安卓实测）：本页**没有 NavBar**，内容是通栏背景图的
       *    「开户落地页」⇒ 必须处理顶部安全区，
       *    否则顶部会被手机状态栏 / 刘海**遮挡**。
       *
       *    ⚠️ 本页是**满幅页**（原型 `.oa-landing` L1122-1128）：
       *       橙色渐变 `.bg{ position:absolute; top:0 }` 从页面最顶端开始，
       *       所以状态栏区域应当是**橙色**，不能是白色，
       *       否则顶部会多出一条与页面主体**异色**的带子。
       *
       *       ⇒ 不在 ScrollView 上加 `paddingTop`（那会让渐变被推下去），
       *         改为把 `insets.top` 传给 `OpenAccountHero`：
       *         渐变铺到屏幕顶边，**内容**整体下移避开状态栏。
       */}
      <ScrollView
        style={st.scroll}
        contentContainerStyle={{
          paddingBottom: insets.bottom + 24,
          flexGrow: 1,
        }}
        showsVerticalScrollIndicator={false}
      >
        {/**
         * ⚠️ 用户需求 2：开户页**占满**屏幕（不留底部空白）。
         *
         * ⚠️⚠️ **2026-11-19 用户需求** —— 点击「一键联系客服」→
         * **弹出系统浏览器**打开客服官网 `https://www.xsklaa.cn/`。
         *
         * （之前是跳 App 内的 `CustomerServiceScreen` 聊天页。）
         */}
        <OpenAccountHero
          fill
          topInset={insets.top}
          onPrimary={() => navigation.navigate('OpenAccount')}
          onLogin={() => navigation.navigate('Auth')}
          onContactService={() => openCustomerService()}
        />
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
});
