/**
 * 消息中心 —— 对应原型 `index.html` 的 `F.消息 / msTab / msRead / msAll`
 *
 * 原型结构：
 *   .seg#msSeg    分段：全部 / 交易 / 系统 / 活动
 *   .fcard        消息卡片容器
 *   .msg          消息行（`.new` 为未读，左侧红点）
 *     .ih  b(标题) small(时间) em(分类)
 *     p    正文
 *   .empty        空状态
 *
 * 消息来源：订单状态推进时由 store 推送（委托审核通过 / 委托成交通知）。
 */
import React, { useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { NavBar } from '../components/ui';
import { SegRow, FCard } from '../components/forms';
import { ScalePressable } from '../components/press';
import { useAppStore, type AppMessage } from '../store/useAppStore';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

type Tab = 'all' | 'trade' | 'system' | 'activity';

const TABS: { label: string; value: Tab }[] = [
  { label: '全部', value: 'all' },
  { label: '交易', value: 'trade' },
  { label: '系统', value: 'system' },
  { label: '活动', value: 'activity' },
];

const CAT_LABEL: Record<AppMessage['cat'], string> = {
  trade: '交易',
  system: '系统',
  activity: '活动',
};

export function MessagesScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, up } = useTheme();

  const messages = useAppStore((s) => s.messages);
  const readMsgs = useAppStore((s) => s.readMsgs);
  const readMessage = useAppStore((s) => s.readMessage);
  const readAllMessages = useAppStore((s) => s.readAllMessages);

  const [tab, setTab] = useState<Tab>('all');

  const list = useMemo(
    () => (tab === 'all' ? messages : messages.filter((m) => m.cat === tab)),
    [messages, tab],
  );

  const unreadCount = messages.filter((m) => !readMsgs.includes(m.id)).length;

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar
          title="消息中心"
          onBack={() => navigation.goBack()}
          right={
            unreadCount > 0 ? (
              <ScalePressable onPress={readAllMessages} scale={0.92} duration={120} hitSlop={8}>
                <Text style={[st.markAll, { color: colors.t2, fontSize: 14 * fontScale }]}>
                  全部已读
                </Text>
              </ScalePressable>
            ) : undefined
          }
        />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
        showsVerticalScrollIndicator={false}
      >
        {/* 原型 `<div class="seg" id="msSeg"></div>` —— 位于 `.fbody` 内 */}
        <SegRow options={TABS} value={tab} onChange={setTab} />

        {list.length === 0 ? (
          <View style={st.empty}>
            <Text style={{ color: colors.t3, fontSize: 16 * fontScale }}>暂无消息</Text>
          </View>
        ) : (
          <FCard>
            {list.map((m, mi) => {
              const unread = !readMsgs.includes(m.id);
              return (
                <ScalePressable
                  key={m.id}
                  onPress={() => readMessage(m.id)}
                  scale={0.995}
                  duration={120}
                  style={[
                    st.msg,
                    { borderTopColor: colors.rowLine },
                    /**
                     * 原型 `.msg:first-child{ border-top:0 }`
                     */
                    mi === 0 && { borderTopWidth: 0 },
                  ]}
                >
                  {unread ? (
                    <View style={[st.unreadDot, { backgroundColor: up }]} />
                  ) : null}
                  <View style={st.ih}>
                    {/**
                     * 原型 `<b style="font-size:14px">${m.t}</b>`
                     * ⚠️ `<b>` 默认 font-weight:bold（700），不可用 500。
                     *   `.ih b{ font-size:15px }` 被内联 `font-size:14px` 覆盖。
                     */}
                    <Text
                      style={[
                        st.ihTitle,
                        { color: colors.t1, fontSize: 14 * fontScale, lineHeight: 20 },
                      ]}
                    >
                      {m.title}
                    </Text>
                    {/* 原型 `.ih small{ color:#98A1B2; font-size:11px }` */}
                    <Text
                      style={[
                        st.ihTime,
                        { color: '#98A1B2', fontSize: 11 * fontScale, lineHeight: 16 },
                      ]}
                    >
                      {mdhm(m.ts)}
                    </Text>
                    {/**
                     * 原型 `.ih em{ margin-left:auto; font-style:normal; font-size:11px;
                     *                 color:var(--ac); background:var(--tint);
                     *                 padding:2px 8px; border-radius:10px; white-space:nowrap }`
                     */}
                    <View style={[st.ihCat, { backgroundColor: colors.tint }]}>
                      <Text style={{ color: colors.ac, fontSize: 11 * fontScale, lineHeight: 16 }}>
                        {CAT_LABEL[m.cat]}
                      </Text>
                    </View>
                  </View>
                  {/**
                   * 原型 `.msg p{ font-size:12.5px; color:#677085; margin-top:4px; line-height:1.5 }`
                   * → 行高 12.5 × 1.5 = 18.75px
                   */}
                  <Text
                    style={[
                      st.msgBody,
                      { color: '#677085', fontSize: 12.5 * fontScale, lineHeight: 18.75 },
                    ]}
                  >
                    {m.body}
                  </Text>
                </ScalePressable>
              );
            })}
          </FCard>
        )}
      </ScrollView>
    </View>
  );
}

/**
 * 原型消息时间：`toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})`
 *
 * ⚠️ `zh-CN` 的短格式用 **`/`** 分隔（`11/01 18:27`），不是 `-`。
 */
function mdhm(ts: number): string {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
  /** 原型 `.nav .rt{ font-size:14px; color:#666; font-weight:400 }` */
  markAll: { fontWeight: '400' },

  /* .msg —— 原型 `padding:12px 14px 12px 18px; border-top:1px solid rgba(120,135,165,.1)` */
  msg: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    paddingLeft: 18,
    borderTopWidth: 1,
  },
  /** 原型 `.msg.new:before{ left:7px; top:19px; width:6px; height:6px; border-radius:50% }` */
  unreadDot: {
    position: 'absolute',
    left: 7,
    top: 19,
    width: 6,
    height: 6,
    borderRadius: 3,
  },

  /* .ih —— 原型 `display:flex; align-items:center; gap:6px` */
  ih: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  ihTitle: { fontWeight: '700', flexShrink: 1 },
  ihTime: {},
  /** 原型 `.ih em{ margin-left:auto; padding:2px 8px; border-radius:10px }` */
  ihCat: {
    marginLeft: 'auto',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    overflow: 'hidden',
  },

  /** 原型 `.msg p{ margin-top:4px }` */
  msgBody: { marginTop: 4 },

  /** 原型 `.empty{ text-align:center; padding:60px 0 80px; color:#999; font-size:16px }` */
  empty: { alignItems: 'center', paddingTop: 60, paddingBottom: 80 },
});
