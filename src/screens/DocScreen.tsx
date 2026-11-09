/**
 * 协议文档页 —— 对应原型 `index.html` 的 `openDoc(t)`
 *
 * ```js
 * function openDoc(t){
 *   fpage(t, `<div class="fcard fp" style="font-size:13px;line-height:1.8">${[
 *     `欢迎使用华盛通。本《${t}》为演示文本，用于说明产品功能框架。`,
 *     '一、我们重视您的个人信息与资产安全，所有数据均通过加密通道传输。',
 *     '二、证券投资存在市场风险、汇率风险及流动性风险，过往表现不代表未来收益。',
 *     '三、融资融券、期权、轮证等杠杆产品可能导致亏损超过本金，请审慎评估自身风险承受能力。',
 *     '四、如有疑问，请通过在线客服或客服热线与我们联系。',
 *   ].map(p => `<p style="margin-bottom:10px">${p}</p>`).join('')}</div>`)
 * }
 * ```
 *
 * ⚠️ 原型是**独立的一页**（`fpage(t, ...)` → push 一个新的 `.sub`），
 *    导航栏标题 = 协议名，卡片内是 5 段 13px / line-height 1.8 的文字，
 *    每段 `margin-bottom:10px`。
 *
 * ⚠️ 三份协议（用户协议 / 隐私政策 / 风险披露声明）**正文完全相同**，
 *    只有标题和首段里的协议名不同 —— RN 必须照搬，不能各写各的。
 */
import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { FCard } from '../components/forms';
import { NavBar } from '../components/ui';
import { isAuditMode } from '../utils/audit';
import * as api from '../api';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/** 三份协议共用的正文段落（首段含协议名占位 `{T}`） */
const DOC_PARAS = [
  '欢迎使用华盛通。本《{T}》为产品功能说明文本，用于说明产品功能框架。',
  '一、我们重视您的个人信息与资产安全，所有数据均通过加密通道传输。',
  '二、证券投资存在市场风险、汇率风险及流动性风险，过往表现不代表未来收益。',
  '三、融资融券、期权、轮证等杠杆产品可能导致亏损超过本金，请审慎评估自身风险承受能力。',
  '四、如有疑问，请通过在线客服或客服热线与我们联系。',
];

export function DocScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<RouteProp<RootStackParamList, 'Doc'>>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale } = useTheme();

  const title = route.params?.title ?? '用户协议';
  const docType = route.params?.type;

  /**
   * ⚠️ **后端接入** —— 协议正文（`GET /config/docs/{type}`）。
   *
   * 后端仅提供 3 种类型：`userAgreement` / `privacyPolicy` / `riskDisclosure`；
   * 实测其它 type 一律 `40400 协议类型不存在`。
   *
   * 未传 `type` 或后端无数据 ⇒ 回退静态 `DOC_PARAS`（原型文案）。
   */
  const [paras, setParas] = useState<string[]>(DOC_PARAS);
  useEffect(() => {
    if (isAuditMode() || !docType) return;
    let alive = true;
    api.content
      .fetchDoc(docType)
      .then((d) => {
        if (!alive) return;
        const list = d?.paragraphs;
        if (Array.isArray(list) && list.length) setParas(list);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [docType]);

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title={title} onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
      >
        {/*
         * 原型 `<div class="fcard fp" style="font-size:13px;line-height:1.8">`
         *   `.fp{ padding:14px }` —— 卡片内边距 14px。
         *   文字 13px、line-height 1.8 → 23.4px。
         */}
        <FCard padded>
          {paras.map((p, i) => (
            <Text
              key={i}
              style={[
                st.para,
                {
                  color: colors.t1,
                  fontSize: 13 * fontScale,
                  lineHeight: 23.4 * fontScale,
                },
              ]}
            >
              {p.replace('{T}', title)}
            </Text>
          ))}
        </FCard>
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
  /** 原型 `<p style="margin-bottom:10px">` */
  para: { marginBottom: 10 },
});
