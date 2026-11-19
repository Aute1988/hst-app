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
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { NavBar } from '../components/ui';
import { SegRow, FCard } from '../components/forms';
import { ScalePressable } from '../components/press';
import { useAppStore, type AppMessage } from '../store/useAppStore';
import { isAuditMode } from '../utils/audit';
import { toMs } from '../utils/format';
import * as api from '../api';
import { onUserMessage } from '../api/userMessageBus';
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

/**
 * ⚠️ **后端接入** —— 后端 `cat` 枚举与前端不一致：
 *   后端实测返回 `'margin'`（融资融券），前端只有 trade / system / activity。
 *   ⇒ 未知分类统一落到 `'trade'`（交易类）。
 */
function toFrontCat(cat: string): AppMessage['cat'] {
  if (cat === 'system' || cat === 'activity') return cat;
  return 'trade';
}

export function MessagesScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, up } = useTheme();

  const messages = useAppStore((s) => s.messages);
  const readMessage = useAppStore((s) => s.readMessage);
  const readAllMessages = useAppStore((s) => s.readAllMessages);
  const setMessages = useAppStore((s) => s.setMessages);
  /** ⚠️ **2026-11-14** —— 后端权威未读数 */
  const setUnreadCount = useAppStore((s) => s.setUnreadCount);

  const [tab, setTab] = useState<Tab>('all');

  /**
   * ⚠️ **拉取消息列表**（`GET /user/messages`）。
   *
   * ⚠️ **2026-11-12：远端为空也覆盖本地** ——
   * 之前 `if (!list.length) return;` ⇒ 保留本地 mock 消息，
   * 显示的是**编造的消息**。
   * ⇒ 现在：后端返回什么就显示什么（空 ⇒ 空状态）。
   * ⚠️ 未登录时后端返 401 ⇒ 忽略（保持空）。
   *
   * ⚠️ **2026-11-14 内测反馈 #1** —— 同时写入后端返回的 `unreadCount`
   *   （文档 6.9），供全站角标使用。
   */
  const loadMessages = useCallback(() => {
    if (isAuditMode()) return;
    api.user
      .fetchMessages({ page: 1, pageSize: 50 })
      .then(
        (r) => {
          const list = r?.list ?? [];
          setMessages(
            list.map((m) => ({
              id: m.id,
              cat: toFrontCat(m.cat),
              title: m.title,
              body: m.body,
              ts: m.ts,
              read: m.read,
            })),
          );
          /**
           * ⚠️ **2026-11-14** —— 后端给了权威未读数就用它；
           * 没给（老后端）才退回前端自算。
           */
          const uc = r?.unreadCount;
          if (typeof uc === 'number' && Number.isFinite(uc)) {
            setUnreadCount(uc);
          } else {
            setUnreadCount(list.filter((m) => !m.read).length);
          }
        },
        () => {},
      );
  }, [setMessages, setUnreadCount]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  /**
   * ⭐ **2026-11-15** —— 接收 Socket 推送的**用户消息**信号。
   *
   * 后端 `Socket::sendToUser()` 推 `actions = 'sendUserMessage'`
   * ⇒ App 根节点收到后广播到 `userMessageBus` ⇒ 这里收到即**重新拉一次**。
   *
   * ⚠️ 推送只作为「有新消息」的**信号**（不带权威数据），
   *    列表内容仍以 `GET /user/messages` 为准。
   */
  useEffect(() => {
    if (isAuditMode()) return;
    return onUserMessage(() => {
      loadMessages();
    });
  }, [loadMessages]);

  const list = useMemo(
    () => (tab === 'all' ? messages : messages.filter((m) => m.cat === tab)),
    [messages, tab],
  );

  /**
   * ⚠️ **2026-11-14 内测反馈 #1** —— 未读判定**以��端 `read` 字段为准**。
   *
   * 之前用本地 `readMsgs` 判定 ⇒ 与后端不同步 ⇒ 小红点与角标数字对不上。
   * 现在 `setMessages` 已把后端 `read` 写进 `m.read` ⇒ 直接用它。
   */
  const isUnread = (m: (typeof messages)[number]): boolean => !m.read;
  const unreadCount = messages.filter(isUnread).length;

  /**
   * ⚠️ **后端接入** —— 「全部已读」同步到后端（`POST /user/messages/read-all`）。
   */
  const onReadAll = () => {
    readAllMessages();
    if (!isAuditMode()) {
      api.user.readAllMessages().catch(() => {});
    }
  };

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar
          title="消息中心"
          onBack={() => navigation.goBack()}
          right={
            unreadCount > 0 ? (
              <ScalePressable onPress={onReadAll} scale={0.92} duration={120} hitSlop={8}>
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
              /** ⚠️ 2026-11-14：以��端 `read` 为准 */
              const unread = isUnread(m);
              return (
                <ScalePressable
                  key={m.id}
                  onPress={() => {
                    readMessage(m.id);
                    /**
                     * ⚠️ **后端接入** —— 单条已读同步（`POST /user/messages/{id}/read`）。
                     */
                    if (!isAuditMode()) {
                      api.user.readMessage(m.id).catch(() => {});
                    }
                  }}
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
 *
 * ⚠️ **2026-11-14 P1-6 修复** —— 必须先过 `toMs()`。
 *
 * 后端 `GET /user/messages` 的 `ts` 实测是 **`2026000`**（年份×1000），
 *   直接 `new Date(2026000)` ⇒ 渲染成 **1970-01-24**（假时间）。
 *
 * ⇒ 现在用 `toMs()` 归一；无效值（后端缺陷）显示 `--`。
 */
function mdhm(ts: number): string {
  const ms = toMs(ts);
  if (ms <= 0) return '--';
  const d = new Date(ms);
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
