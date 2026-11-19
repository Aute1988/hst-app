/**
 * 在线客服 —— 对应原型 `组件/功能页/77_在线客服.html`
 *
 * 智能问答：快捷问题 + 聊天列表 + 输入框
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';

import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { shadowCss, sh1Layers } from '../theme/shadows';
import { NavBar } from '../components/ui';
import { AccentGradient } from '../components/hero';
import { ScalePressable } from '../components/press';
import { isAuditMode } from '../utils/audit';
import * as api from '../api';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

interface ChatItem {
  id: string;
  from: 'bot' | 'me';
  text: string;
}

export function CustomerServiceScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale } = useTheme();
  const scrollRef = useRef<React.ElementRef<typeof ScrollView>>(null);
  /** 消息序号自增器 */
  const msgSeq = useRef(0);

  const [input, setInput] = useState('');
  const [chat, setChat] = useState<ChatItem[]>([
    {
      id: 'b0',
      from: 'bot',
      text: '您好，我是华盛智能客服小华 👋\n请问有什么可以帮您？',
    },
  ]);
  /** 原型 `.bub.typing` —— 客服「正在输入…」占位气泡 */
  const [typing, setTyping] = useState(false);

  /**
   * ⚠️ **后端接入** —— 快捷问题（`GET /support/quick-questions`）。
   *
   * 后端实测返回 6 条真实热门问题（如何开户 / 怎么入金 / 交易时间 / 手续费 /
   * 新股申购 / 忘记密码）。后端为空 ⇒ 回退静态 `QUICK_QUESTIONS`。
   *
   * ⚠️ 审计模式跳过远端，避免污染静态基线。
   */
  const [remoteQuestions, setRemoteQuestions] = useState<string[]>([]);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.content.fetchQuickQuestions().then(
      (r) => {
        if (alive) setRemoteQuestions(r ?? []);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, []);

  /**
   * ⚠️ **纯后端数据**（2026-11-12）—— 不再回退静态 `QUICK_QUESTIONS`。
   * 后端 `/support/quick-questions` 实测返回 6 条真实问题。
   */
  const quickQuestions = remoteQuestions;

  /**
   * 发送消息
   *
   * ⚠️ **纯后端**（2026-11-12）—— 不再使用本地关键词匹配 `botReply`
   *    （那是写死的演示 FAQ，不是真实客服知识库）。
   *    现在只发 `POST /support/chat`，用后端返回的 `answer` 渲染。
   *
   * ⚠️ 后端参数名是 **`question`**（不是 `message`）——见 `api/content.ts`。
   */
  const send = (text?: string) => {
    const question = (text ?? input).trim();
    if (!question) return;

    // 使用递增序号作为消息 id，避免在渲染期调用不纯函数
    msgSeq.current += 1;
    const seq = msgSeq.current;
    const userItem: ChatItem = { id: `u${seq}`, from: 'me', text: question };

    setChat((prev) => [...prev, userItem]);
    setInput('');
    /** 原型 `chatSend`：等待后端回答时显示 typing 气泡 */
    setTyping(true);

    const scrollEnd = () => {
      setTimeout(() => {
        scrollRef.current?.scrollToEnd({ animated: true });
      }, 60);
    };

    /**
     * ⚠️ 后端无匹配（`matched: false`）⇒ 明确告诉用户「未匹配到答案」，
     *    不再伪造一段本地 FAQ 文案。
     */
    api.content
      .chat(question)
      .then((r) => {
        const item: ChatItem = {
          id: `b${seq}`,
          from: 'bot',
          text: r?.matched
            ? r.answer
            : '抱歉，未能匹配到相关问题。您可以点击下方常见问题，或稍后联系人工客服。',
        };
        setChat((prev) => {
          const exists = prev.some((m) => m.id === `b${seq}`);
          return exists ? prev.map((m) => (m.id === `b${seq}` ? item : m)) : [...prev, item];
        });
        setTyping(false);
        scrollEnd();
      })
      .catch(() => {
        const item: ChatItem = {
          id: `b${seq}`,
          from: 'bot',
          text: '网络异常，暂时无法获取客服回复，请稍后重试。',
        };
        setChat((prev) => {
          const exists = prev.some((m) => m.id === `b${seq}`);
          return exists ? prev.map((m) => (m.id === `b${seq}` ? item : m)) : [...prev, item];
        });
        setTyping(false);
        scrollEnd();
      });
  };

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar
          title="在线客服"
          subtitle="智能客服 24h · 人工 9:00-22:00"
          onBack={() => navigation.goBack()}
        />
      </View>

      <KeyboardAvoidingView
        style={st.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={insets.top + 48}
      >
        <ScrollView
          ref={scrollRef}
          style={st.flex}
          contentContainerStyle={st.chatWrap}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {chat.map((m) =>
            m.from === 'bot' ? (
              <View
                key={m.id}
                style={[
                  st.bub,
                  st.bubBot,
                  {
                    backgroundColor: colors.card,
                    /**
                     * 原型 `.bub{ box-shadow:var(--sh1) }` —— **两段**：
                     *   `0 1px 2px rgba(16,32,72,.06)` + `0 4px 12px rgba(16,32,72,.06)`
                     * RN legacy shadow 只能表达单层 → 必须用 `boxShadow`。
                     */
                    boxShadow: shadowCss(sh1Layers(colors.isDark)),
                  },
                ]}
              >
                <Text
                  style={{
                    color: colors.t1,
                    fontSize: 13.5 * fontScale,
                    /**
                     * 原型 `.bub{ font-size:13.5px; line-height:1.55 }` → 20.925px
                     */
                    lineHeight: 13.5 * 1.55 * fontScale,
                  }}
                >
                  {m.text}
                </Text>
              </View>
            ) : (
              <View key={m.id} style={[st.bub, st.bubMe]}>
                <AccentGradient style={st.bubMeFill}>
                  <Text
                    style={{
                      color: '#FFFFFF',
                      fontSize: 13.5 * fontScale,
                      lineHeight: 21,
                    }}
                  >
                    {m.text}
                  </Text>
                </AccentGradient>
              </View>
            ),
          )}
          {typing ? (
            <View
              style={[
                st.bub,
                st.bubBot,
                {
                  backgroundColor: colors.card,
                  boxShadow: shadowCss(sh1Layers(colors.isDark)),
                },
              ]}
            >
              <Text style={{ color: colors.t3, fontSize: 13.5 * fontScale, lineHeight: 21 }}>
                正在输入…
              </Text>
            </View>
          ) : null}
        </ScrollView>

        {/* `.qk` 快捷问题 */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={st.quickWrap}
          style={st.quickScroll}
          keyboardShouldPersistTaps="handled"
        >
          {quickQuestions.map((q) => (
            <ScalePressable
              key={q}
              onPress={() => send(q)}
              scale={0.96}
              duration={100}
              style={[
                st.quickChip,
                {
                  backgroundColor: colors.card,
                  /** 原型 `.qk span{ box-shadow:var(--sh1) }` */
                  boxShadow: shadowCss(sh1Layers(colors.isDark)),
                },
              ]}
            >
              <Text style={{ color: colors.ink, fontSize: 12 * fontScale }}>{q}</Text>
            </ScalePressable>
          ))}
        </ScrollView>

        {/* `.cin` 输入框 */}
        <View
          style={[
            st.inputBar,
            {
              backgroundColor: colors.card,
              borderTopColor: colors.line,
              /** 原型 `.cin { padding:8px 12px 12px }` —— 底部固定 12px，再叠加安全区 */
              paddingBottom: 12 + insets.bottom,
            },
          ]}
        >
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="请输入您的问题"
            placeholderTextColor={colors.t3}
            style={[
              st.input,
              {
                backgroundColor: colors.isDark ? '#18223A' : '#F1F3F7',
                color: colors.t1,
                fontSize: 13.5 * fontScale,
              },
            ]}
            onSubmitEditing={() => send()}
            returnKeyType="send"
          />
          <ScalePressable
            onPress={() => send()}
            disabled={!input.trim()}
            scale={0.96}
            duration={100}
            style={[st.sendBtn, { opacity: input.trim() ? 1 : 0.4 }]}
          >
            <AccentGradient style={st.sendBtnFill}>
              <Text style={{ color: '#FFFFFF', fontSize: 13 * fontScale }}>发送</Text>
            </AccentGradient>
          </ScalePressable>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  chatWrap: { padding: 12, gap: 10 },
  bub: {
    maxWidth: '80%',
    borderRadius: 14,
  },
  bubBot: {
    alignSelf: 'flex-start',
    borderTopLeftRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  bubMe: { alignSelf: 'flex-end', borderTopRightRadius: 4, overflow: 'hidden' },
  bubMeFill: { paddingHorizontal: 12, paddingVertical: 9 },
  /** 横向滚动容器本身高度由内容决定，不参与纵向拉伸 */
  quickScroll: { flexGrow: 0, backgroundColor: 'transparent' },
  quickWrap: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    /** 交叉轴不拉伸 —— 原型 `.qk span { flex:none }`，药丸高度由内容决定 */
    alignItems: 'center',
  },
  quickChip: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 14,
    flexGrow: 0,
    flexShrink: 0,
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    height: 36,
    borderRadius: 18,
    paddingHorizontal: 14,
    padding: 0,
    outlineWidth: 0,
  },
  sendBtn: {
    height: 36,
    borderRadius: 18,
    overflow: 'hidden',
    /**
     * 原型 `.cin button { padding:0 16px; border-radius:18px; background:var(--acg); color:#fff; font-size:13px }`
     * —— 按钮宽度 = 文字宽 + 左右各 16px（实测 26 + 32 = 58px），高度 36px。
     * 故宽度自适应、高度固定；渐变层铺满整个按钮。
     */
    flexGrow: 0,
    flexShrink: 0,
  },
  sendBtnFill: {
    paddingHorizontal: 16,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
