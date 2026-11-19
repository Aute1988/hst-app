/**
 * 帮助中心 —— 对应原型 `组件/功能页/70_帮助中心.html`
 *
 * FAQ 搜索 + 折叠展开 + 在线客服 / 电话客服入口
 */
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, TextInput, StyleSheet, Animated } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { cardShadowCss } from '../theme/shadows';
import { NavBar } from '../components/ui';
import { Search } from '../icons/generated';
import { useCollapseAuto } from '../hooks/useAnimations';
import { ScalePressable, ShiftPressable } from '../components/press';
import { isAuditMode } from '../utils/audit';
import { openCustomerService } from '../utils/customerService';
import * as api from '../api';
import type { ApiFaq } from '../api/types';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList, 'HelpCenter'>;

/**
 * ⚠️ **2026-11-15 用户需求** —— 不展示的 FAQ 关键词（问题 + 答案一起不显示）。
 *
 * - `新股申购后资金如何冻结` —— 用户明确要求删除该问答。
 *
 * ⚠️ 后端 `GET /support/faq` 不动 ⇒ 在前端过滤。
 */
const HIDDEN_FAQ_KEYS = ['新股申购后资金如何冻结'];

export function HelpCenterScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale } = useTheme();

  const [keyword, setKeyword] = useState('');
  const [openIdx, setOpenIdx] = useState<number | null>(null);

  /**
   * ⚠️ **后端接入** —— FAQ（`GET /support/faq`）+ 热门问题（`GET /support/quick-questions`）。
   *
   * 后端实测：`/support/faq` 当前返回**空数组**，但 `/support/quick-questions`
   * 返回 6 条真实热门问题（如何开户 / 怎么入金 / 交易时间 / 手续费 / 新股申购 / 忘记密码）。
   *
   * ⇒ FAQ 用后端（`{q,a}`），后端为空时回退静态 `FAQ_ENTRIES`；
   *   热门问题用后端覆盖前几个问题（后端只有问句，用「点击查看客服会话」兜底）。
   *
   * ⚠️ 审计模式跳过远端，避免污染静态基线。
   */
  const [remoteFaq, setRemoteFaq] = useState<ApiFaq[]>([]);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.content.fetchFaq().then(
      (r) => {
        if (alive) setRemoteFaq(r ?? []);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, []);

  const list = useMemo(() => {
    /**
     * ⚠️ **2026-11-15 用户需求** —— 「新股申购后资金如何冻结」这个问题和答案删除。
     *
     * 后端 `GET /support/faq` 目前会返回这一条：
     *   Q: 新股申购后资金如何冻结？
     *   A: 仅支持现金认购，认购成功即冻结「每手金额 × 手数」，未中签部分在上市日前全额解冻退回法币钱包。
     *
     * ⇒ 前端**过滤掉**，不展示（后端数据不动）。
     */
    const base = remoteFaq.filter((f) => !HIDDEN_FAQ_KEYS.some((k) => f.q.includes(k)));
    const kw = keyword.trim().toLowerCase();
    if (!kw) return base;
    return base.filter(
      (f) => f.q.toLowerCase().includes(kw) || f.a.toLowerCase().includes(kw),
    );
  }, [keyword, remoteFaq]);

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title="帮助中心" onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* 搜索 —— 原型 `.search-in { display:flex; align-items:center; gap:8px; margin:12px 12px 0;
            height:38px; border-radius:22px; background:#F2F3F5; padding:0 16px; color:#aaa }` */}
        <View style={st.searchWrap}>
          <View
            style={[
              st.searchBox,
              { backgroundColor: colors.isDark ? '#18223A' : '#F2F3F5' },
            ]}
          >
            {/* 原型 `IC.search.replace('#222','#999')` + `width="16" height="16"` */}
            <Search size={16} color="#999999" />
            <TextInput
              value={keyword}
              onChangeText={setKeyword}
              placeholder="搜索问题，如：入金、新股"
              placeholderTextColor="#AAAAAA"
              style={[st.searchInput, { color: colors.t1, fontSize: 13.5 * fontScale }]}
            />
          </View>
        </View>

        {/* FAQ —— 原型 `.fcard.faq { margin:10px 12px 0; border-radius:14px; overflow:hidden }`
            阴影来自 `.fcard{ box-shadow: var(--sh1), var(--hl) }`（含 inset 高光 → 必须用 boxShadow）*/}
        <View
          style={[
            st.card,
            { backgroundColor: colors.card, boxShadow: cardShadowCss(colors.isDark) },
          ]}
        >
          {list.length === 0 ? (
            // 原型 faqRender(): '<div class="empty" style="padding:30px 0">没有找到相关问题</div>'
            <Text style={[st.empty, { color: '#999999', fontSize: 13.5 * fontScale }]}>
              没有找到相关问题
            </Text>
          ) : (
            list.map((f, i) => {
              const open = openIdx === i;
              return (
                <FaqRow
                  key={f.q}
                  question={f.q}
                  answer={f.a}
                  open={open}
                  first={i === 0}
                  onToggle={() => setOpenIdx(open ? null : i)}
                />
              );
            })
          )}
        </View>

        {/* 客服入口 —— 原型 `.fact { display:grid; grid-template-columns:repeat(4,1fr); gap:8px; margin:10px 12px 0 }`
            （本页为 2 列：`style="grid-template-columns:1fr 1fr"`）
            `.fact button { height:40px; border-radius:12px; background:#fff; font-size:12.5px; color:var(--ink); font-weight:500 }`

            ⚠️ 用户要求：**删除「电话客服」按钮**（原型有 2 个：在线客服 / 电话客服）。
            这是用户明确指定的偏离，故只保留「在线客服」一个按钮，并独占整行。 */}
        <View style={st.actionRow}>
          <ShiftPressable
            onPress={() => openCustomerService()}
            style={[
              st.actionBtn,
              {
                backgroundColor: colors.card,
                /**
                 * ⚠️ 原型 `.fact button{ box-shadow: var(--sh1), var(--hl) }`
                 *    —— `--hl` 含 inset 高光 → RN legacy shadow 无法表达，必须用 boxShadow。
                 */
                borderWidth: 0,
                boxShadow: cardShadowCss(colors.isDark),
              },
            ]}
          >
            <Text style={[st.actionText, { color: colors.ink, fontSize: 12.5 * fontScale }]}>
              在线客服
            </Text>
          </ShiftPressable>
        </View>
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
  /** 原型 `.search-in` 的外层 `margin:12px 12px 0` */
  searchWrap: { marginHorizontal: 12, marginTop: 12 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 22,
    paddingHorizontal: 16,
    height: 38,
  },
  searchInput: { flex: 1, padding: 0, outlineWidth: 0 },
  /** 原型 `.fcard { margin:10px 12px 0; border-radius:14px }` —— 内边距由 `.q2` / `.a2` 自行提供 */
  card: {
    marginHorizontal: 12,
    marginTop: 10,
    borderRadius: 14,
    overflow: 'hidden',
  },
  qRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  qText: { flex: 1 },
  /**
   * ⚠️ 原型 `.faq .q2:after` 是**参与正常流**的块级伪元素（display:block），
   *    在 `justify-content:space-between` 的 flex 行里落在最右。
   *    宽度 = 字符本身宽度（`+` 约 7.5px @13.5px），无固定宽度容器。
   *    `text-align` 继承 `.q2` 的 `start`（不是 right）。
   */
  qMark: {
    includeFontPadding: false,
  },
  /** 原型 `.faq .a2 { padding:0 14px 12px; font-size:12.5px; color:#677085; line-height:1.6 }` */
  answer: {
    fontSize: 12.5,
    color: '#677085',
    lineHeight: 20,
  },
  answerInner: { paddingHorizontal: 14, paddingBottom: 12 },
  /** 原型 `.fact { margin:10px 12px 0; gap:8px }` */
  actionRow: { flexDirection: 'row', gap: 8, marginHorizontal: 12, marginTop: 10 },
  actionBtn: {
    flex: 1,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /**
   * ⚠️ 原型 `.fact button` 是 `<button>` → 默认 `text-align:center`。
   *    RN 的 `<Text>` 默认 `start` → 必须显式写 `center`。
   */
  actionText: {
    fontSize: 12.5,
    fontWeight: '500',
    textAlign: 'center',
  },
  /**
   * ⚠️ 原型 `.empty{ text-align:center; padding:60px 0 80px; color:#999; font-size:16px }`
   *    但 `faqRender()` 内的空态**内联覆盖**为 `style="padding:30px 0"`，
   *    且 `index.html` 的移动端覆盖（L489）为 `font-size:13.5px`。
   */
  empty: { textAlign: 'center', paddingVertical: 30 },
});

/* ------------------------------------------------------------------ *
 * FAQ 单行 —— 对应原型 `.faq .q2` + `.faq .a2`
 *   `.faq .q2 { padding:13px 14px; border-top:1px solid rgba(120,135,165,.1);
 *               font-size:13.5px; display:flex; justify-content:space-between }`
 *   `.faq .q2:after { content:"+"; color:#98A1B2 }`
 *   `.faq .q2.open:after { content:"−" }`
 *   `.faq .a2 { display:none; padding:0 14px 12px; font-size:12.5px;
 *               color:#677085; line-height:1.6 }`
 *   `.faq .q2.open + .a2 { display:block }`
 *
 * 这里用 `useCollapseAuto`（高度 0 → 内容高度，.25s ease）还原展开/收起过渡，
 * 并让「+ / −」随展开状态交叉淡入淡出。
 * ------------------------------------------------------------------ */
function FaqRow({
  question,
  answer,
  open,
  first,
  onToggle,
}: {
  question: string;
  answer: string;
  open: boolean;
  /** 首行不显示顶部边框（原型 `.faq .q2:first-child { border-top:0 }`） */
  first?: boolean;
  onToggle: () => void;
}) {
  const { colors, fontScale } = useTheme();
  const collapse = useCollapseAuto(open, 250);

  return (
    <View>
      <ScalePressable
        onPress={onToggle}
        scale={0.99}
        duration={120}
        style={[
          st.qRow,
          !first && {
            borderTopWidth: 1,
            borderTopColor: 'rgba(120,135,165,0.1)',
          },
        ]}
      >
        <Text style={[st.qText, { color: colors.t1, fontSize: 13.5 * fontScale }]}>{question}</Text>
        {/*
         * ⚠️ 原型 `.faq .q2:after{ content:"+"; color:#98A1B2 }`
         *    `.faq .q2.open:after{ content:"−" }`（U+2212 真减号）
         *    —— 是**同一个**伪元素**切换 content**，无过渡、无旋转、无交叉淡入。
         *    字号继承 `.q2` 的 13.5px（不是 16px），色 #98A1B2。
         *    位置：`.q2` 是 `display:flex; justify-content:space-between`
         *    → 伪元素落在 content box **最右侧**（右边界 = 12+366-14 = 364）。
         */}
        <Text
          style={[
            st.qMark,
            { color: '#98A1B2', fontSize: 13.5 * fontScale, lineHeight: 20 },
          ]}
        >
          {open ? '−' : '+'}
        </Text>
      </ScalePressable>

      {/* 折叠内容（高度动画） */}
      <Animated.View style={collapse.style}>
        <View
          style={[st.answerInner, collapse.innerStyle]}
          onLayout={(e) => collapse.onLayout(e.nativeEvent.layout.height)}
        >
          <Text style={[st.answer, { color: '#677085', fontSize: 12.5 * fontScale }]}>{answer}</Text>
        </View>
      </Animated.View>
    </View>
  );
}
