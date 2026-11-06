/**
 * 交易权限说明页 —— 「交易权限」页右上角入口
 *
 * 文案（⚠️ 用户需求本轮更新 · 开户只开一个市场 + 门槛按开户市场区分）：
 *   交易权限说明
 *   开通规则与生效方式
 *   1. 门槛怎么算
 *      累计净入金 = 累计充值 − 累计提现，不同币种按参考汇率折合人民币计算。
 *   2. 开户市场
 *      开户时只能选择一个市场（A股 / 港股 / 美股），开户即默认该市场可交易；
 *      若要交易其他市场，需在「交易权限」页另行申请。
 *   3. 门槛标准
 *      开 A股账户：申请港股需累计净入金满 30 万元，申请美股需满 50 万元。
 *      开港股账户：申请 A股需累计净入金满 30 万元，申请美股需满 50 万元。
 *      开美股账户：申请 A股需累计净入金满 30 万元，申请港股需满 50 万元。
 *   4. 审核与生效
 *      提交申请后约 1 个工作日完成审核，审核通过即时生效；审核中可随时撤销申请。
 *   5. 其他
 *      港股、美股新股申购需先开通该市场交易权限；各市场权限互不影响，可分别申请。
 *   [我知道了]
 *
 * 布局沿用项目通用二级页结构：
 *   - `NavBar`（标题「交易权限说明」）
 *   - 卡片内正文（`.fcard.fp` —— 13px / line-height 1.8）
 *   - 固定底栏 + 「我知道了」渐变按钮（点击返回）
 */
import React from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { NavBar } from '../components/ui';
import { FCard } from '../components/forms';
import { AccentGradient } from '../components/hero';
import { ScalePressable } from '../components/press';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/** 说明条目 —— 标题 + 正文 */
const SECTIONS: { title: string; body: string }[] = [
  {
    title: '1. 门槛怎么算',
    body: '累计净入金 = 累计充值 − 累计提现，不同币种按参考汇率折合人民币计算。',
  },
  {
    title: '2. 开户市场',
    body: '开户时只能选择一个市场（A股 / 港股 / 美股），开户即默认该市场可交易；若要交易其他市场，需在「交易权限」页另行申请。',
  },
  {
    title: '3. 门槛标准',
    body: '开 A股账户：申请港股需累计净入金满 30 万元，申请美股需满 50 万元。\n开港股账户：申请 A股需累计净入金满 30 万元，申请美股需满 50 万元。\n开美股账户：申请 A股需累计净入金满 30 万元，申请港股需满 50 万元。',
  },
  {
    title: '4. 审核与生效',
    body: '提交申请后约 1 个工作日完成审核，审核通过即时生效；审核中可随时撤销申请。',
  },
  {
    title: '5. 其他',
    body: '港股、美股新股申购需先开通该市场交易权限；各市场权限互不影响，可分别申请。',
  },
];

export function TradePermissionDocScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale } = useTheme();

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title="交易权限说明" onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 96 }}
        showsVerticalScrollIndicator={false}
      >
        <FCard padded>
          {/* 主标题 */}
          <Text style={[st.mainTitle, { color: colors.t1, fontSize: 18 * fontScale }]}>
            交易权限说明
          </Text>
          {/* 副标题 */}
          <Text style={[st.subTitle, { color: colors.t3, fontSize: 13 * fontScale }]}>
            开通规则与生效方式
          </Text>

          {SECTIONS.map((s) => (
            <View key={s.title} style={st.section}>
              <Text style={[st.secTitle, { color: colors.t1, fontSize: 14 * fontScale }]}>
                {s.title}
              </Text>
              <Text
                style={[
                  st.secBody,
                  { color: colors.t2, fontSize: 13 * fontScale, lineHeight: 23.4 * fontScale },
                ]}
              >
                {s.body}
              </Text>
            </View>
          ))}
        </FCard>
      </ScrollView>

      {/**
       * 固定底栏 —— 「我知道了」
       *
       * ⚠️ 用户反馈 1：按钮**不要贴着屏幕底部** ⇒ 底栏不再用 `insets.bottom` 贴边，
       *    改为固定 28px 底部留白 + 16px 上留白。
       * ⚠️ 用户反馈 2：按钮**不要有白色底** ⇒ 底栏背景用页面底色 `colors.bg`
       *    （纯白主题下 `colors.card` 是 `#FFFFFF`，会在渐变按钮周围留一圈白底）。
       * ⚠️ 用户反馈 3：按钮**两个边边突出一块纯白色底** ⇒
       *    `expo-linear-gradient` 的原生实现**不裁剪圆角**，渐变矩形会填满整个盒子，
       *    圆角处溢出 ⇒ 用「外层裁剪（overflow hidden + borderRadius）」
       *    包住渐变层，阴影另起一层（阴影层不能裁剪，否则阴影会被切掉）。
       */}
      <View
        style={[
          st.footer,
          { backgroundColor: colors.bg, borderTopColor: colors.line, paddingBottom: 28 },
        ]}
      >
        {/* 外层：只负责阴影 + 圆角裁剪 */}
        <ScalePressable
          onPress={() => navigation.goBack()}
          scale={0.97}
          duration={120}
          style={st.btnWrap}
          accessibilityRole="button"
          accessibilityLabel="我知道了"
        >
          {/* 内层：裁剪渐变层的四角溢出 */}
          <View style={st.btnClip}>
            <AccentGradient style={st.btn}>
              <Text style={[st.btnText, { color: '#FFFFFF', fontSize: 15.5 * fontScale }]}>
                我知道了
              </Text>
            </AccentGradient>
          </View>
        </ScalePressable>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
  /** 主标题 */
  mainTitle: { fontWeight: '700' },
  /** 副标题 */
  subTitle: { marginTop: 4, marginBottom: 4 },
  /** 每个小节 */
  section: { marginTop: 14 },
  /** 小节标题 */
  secTitle: { fontWeight: '600', marginBottom: 4 },
  /** 小节正文 */
  secBody: {},
  /**
   * 固定底栏
   *
   * ⚠️ 用户反馈：按钮**不要有白色底** ⇒ 底栏透明/页面底色，不加白色卡底。
   * ⚠️ 用户反馈：按钮**不要太接近底部** ⇒ 上内边距 16px + 下内边距 28px。
   */
  footer: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 28, borderTopWidth: 1 },
  /**
   * 按钮外层 —— 承载阴影
   *
   * ⚠️ 用户反馈：按钮**两个边边突出一块纯白色底**。
   *
   * 原因（两个叠加）：
   *   1. 外层 `Pressable` 在 Web 端渲染成 `<button>`，**默认没有圆角**
   *      ⇒ 它的投影是**方角**的；
   *   2. 内层渐变是**圆角**的。
   *   ⇒ 方角阴影与圆角渐变对不齐，中间的缝隙透出底栏底色（纯白块）。
   *
   * 解决：外层圆角与渐变圆角**保持一致**（22px），
   *    再用一层 `overflow: hidden` 裁掉 `expo-linear-gradient` 四角溢出的渐变。
   */
  btnWrap: {
    borderRadius: 22,
    boxShadow: '0px 6px 14px rgba(20,28,45,0.25)',
  },
  /**
   * 按钮裁剪层 —— 裁掉 `expo-linear-gradient` 四角溢出的底色
   *
   * ⚠️ `expo-linear-gradient` 的原生实现**不裁剪圆角**，
   *    渐变矩形会铺满整个盒子 ⇒ 圆角处会露出底色。
   *    ⇒ 这里 `overflow: hidden` 裁剪 + 用 `colors.ac` 兜底背景，
   *    即使有残留也只会露出按钮本色，而不是白色块。
   */
  btnClip: { borderRadius: 22, overflow: 'hidden' },
  btn: { height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontSize: 15.5, fontWeight: '600' },
});
