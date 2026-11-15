/**
 * 登录 / 注册 —— 对应原型 `组件/弹层/28_注册.html`、`29_密码登录.html`、`30_验证码登录.html`
 *
 * 以透明模态路由呈现（RootNavigator 中 `presentation: 'transparentModal'`）。
 * 三种模式：密码登录 / 验证码登录 / 注册
 * ⚠️ **2026-11-15**：验证码**不再自动填充** —— 必须用户自己从邮箱读出并填入。
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  TextInput,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Animated,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { FONT_SIZE } from '../theme/tokens';
import { cardShadowCss, glowShadowCss } from '../theme/shadows';
import { useAppStore } from '../store/useAppStore';
import { 显示密码, 隐藏密码 } from '../icons/generated';
import { SheetBody } from '../components/sheet';
import { ScalePressable } from '../components/press';
import { PasswordMeter } from '../components/forms';
import { useMaskFade, useSheetSlide } from '../hooks/useAnimations';
import { useKeyboardHeight } from '../hooks/useKeyboardHeight';
import { useToast } from '../components/toast';
import { persistTokens, syncAccountStatus } from '../hooks/useSession';
import * as api from '../api';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

type Mode = 'password' | 'code' | 'register' | 'forgot';

/** 机构码校验：4~12 位字母或数字 */
function isValidOrg(org: string): boolean {
  return /^[A-Za-z0-9]{4,12}$/.test(org.trim());
}

/** 邮箱校验 */
function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/**
 * 密码强度：0 无 / 1 弱 / 2 中 / 3 强
 *
 * 严格对齐原型 `index.html` 的 `pwMeter(pre)`：
 *   `let sc=0; if(v.length>=8)sc++; if(/[A-Za-z]/.test(v)&&/\d/.test(v))sc++;
 *    if(/[^A-Za-z0-9]/.test(v)||v.length>=12)sc++;`
 *
 * ⚠️ 原型的 3 段判定与「至少 8 位且含字母和数字」**不同**：
 *   - 第 1 段：长度 ≥ 8
 *   - 第 2 段：同时含字母与数字（**不要求大小写都有**）
 *   - 第 3 段：含特殊字符 **或** 长度 ≥ 12
 */
export function pwStrength(pw: string): number {
  if (!pw) return 0;
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (/[A-Za-z]/.test(pw) && /\d/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw) || pw.length >= 12) score += 1;
  return Math.min(3, score);
}

export function AuthScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale } = useTheme();
  /**
   * ⚠️ 用户需求 3：系统键盘会覆盖输入弹窗 → 读取真实键盘高度做避让。
   */
  const keyboardHeight = useKeyboardHeight();

  const setUser = useAppStore((s) => s.setUser);
  const user = useAppStore((s) => s.user);
  /** ⚠️ **后端接入** —— 错误提示 */
  const { showToast } = useToast();

  const [mode, setMode] = useState<Mode>('password');
  const [org, setOrg] = useState(user.org || '');
  const [email, setEmail] = useState(user.email || '');
  const [phone] = useState(user.phone || '');
  /** ⚠️ **后端接入** —— 提交中 / 发码中状态 */
  const [submitting, setSubmitting] = useState(false);
  const [sending, setSending] = useState(false);
  /** ⚠️ **后端接入（1111）** —— 领取测试机构码中 */
  const [pickingOrg, setPickingOrg] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [code, setCode] = useState('');
  const [agreed, setAgreed] = useState(true);
  const [showPw, setShowPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [countdown, setCountdown] = useState(0);
  /** 是否正在播放关闭（缩回）动效 */
  const [closing, setClosing] = useState(false);
  /** 关闭动效只触发一次 */
  const closingRef = useRef(false);

  /** 验证码倒计时 */
  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [countdown]);

  /**
   * ⚠️ 用户需求：「只有注册的时候需要填写机构吗，登录的时候不用。」
   * ⇒ 机构码**只在注册模式**显示且必填；
   *   登录（密码 / 验证码）**不再展示、也不再校验**机构码。
   *
   * ⚠️ **后端接入（1111）** —— 「忘记密码」重置同样**不需要机构码**
   *   （`POST /auth/reset-password` 只收 email + code + newPassword）。
   */
  const needOrg = mode === 'register';
  const orgValid = needOrg ? isValidOrg(org) : true;
  const emailValid = isValidEmail(email);
  const pwValid = password.length >= 8 && /[A-Za-z]/.test(password) && /\d/.test(password);

  /** 当前模式下按钮是否可点 */
  const canSubmit = (() => {
    if (!agreed) return false;
    if (mode === 'register') {
      /**
       * ⚠️ **2026-11-15 修复** —— 注册**必须填验证码**。
       *
       * 之前注册分支**根本没校验 `code`** ⇒ 不点「获取验证码」也能提交
       * ⇒ 后端返 `40101 验证码错误或已过期`，用户看到的是一句天书。
       */
      return orgValid && emailValid && pwValid && password === confirmPw && code.trim().length >= 4;
    }
    if (mode === 'code') {
      return emailValid && code.trim().length >= 4;
    }
    if (mode === 'forgot') {
      /** 重置密码：邮箱 + 验证码 + 新密码（两次一致） */
      return (
        emailValid &&
        code.trim().length >= 4 &&
        pwValid &&
        password === confirmPw
      );
    }
    return emailValid && password.length >= 6;
  })();

  const close = () => {
    /**
     * ⚠️ 用户需求：登录/注册弹层**关闭时也要有动效** —— 从下往上滑出的逆过程
     *    （从上往下缩回去）。
     *
     * 原型 `components.css` L320-322：
     *   `.mask { opacity: 0 → 1; transition: .25s }`
     *   `.sheet{ transform: translateY(100%) → none; transition: transform .28s }`
     * ⇒ 关闭时 `.sheet` 应回到 `translateY(100%)`（向下缩回屏幕外），
     *   `.mask` 淡出。
     *
     * 之前直接 `navigation.goBack()` → 弹层瞬间消失，没有收场动效。
     */
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
  };

  /** 关闭动效播完后再真正退出路由 */
  useEffect(() => {
    if (!closing) return;
    const timer = setTimeout(() => {
      if (navigation.canGoBack()) navigation.goBack();
    }, 260);
    return () => clearTimeout(timer);
  }, [closing, navigation]);

  /**
   * 弹层动效 —— 对应原型 `components.css` L320-322：
   *   `.mask { opacity: 0 → 1; transition: .25s }`
   *   `.sheet{ transform: translateY(100%) → none; transition: transform .28s }`
   *
   * ⚠️ `closing === true` 时把 `visible` 传 false ⇒
   *    `useSheetSlide` 回到 0（向下缩回）、`useMaskFade` 淡出遮罩。
   */
  const maskOpacity = useMaskFade(!closing, 250);
  const slide = useSheetSlide(!closing, 280);

  /**
   * 提交登录 / 注册 —— **走真实后端**。
   *
   * ⚠️ 后端 `send-code` 在测试环境会返回 `testCode`（明文验证码），
   *    便于联调；正式环境该字段应移除。
   */
  const submit = async () => {
    if (!canSubmit || submitting) return;
    setSubmitting(true);
    try {
      /**
       * ⚠️ **后端接入（1111 新增）** —— 「忘记密码」重置流程。
       *
       * 走 `POST /auth/reset-password`（email + code + newPassword，**不鉴权**）。
       * ⚠️ 实测：**重置成功会作废当前 token** ⇒ 重置后直接回登录页，不保留登录态。
       */
      if (mode === 'forgot') {
        await api.auth.resetLoginPassword(
          email.trim(),
          code.trim(),
          password,
        );
        showToast('密码已重置，请使用新密码登录');
        setPassword('');
        setConfirmPw('');
        setCode('');
        setMode('password');
        return;
      }

      let res: Awaited<ReturnType<typeof api.auth.loginWithPassword>>;
      if (mode === 'register') {
        res = await api.auth.register(
          email.trim(),
          password,
          code.trim(),
          org.trim().toUpperCase(),
        );
      } else if (mode === 'code') {
        res = await api.auth.loginWithCode(email.trim(), code.trim());
      } else {
        res = await api.auth.loginWithPassword(email.trim(), password);
      }

      const u = res?.user;
      /**
       * ⚠️ **后端接入** —— 持久化 token（供下次启动恢复会话）。
       */
      if (res?.accessToken) {
        await persistTokens(res.accessToken, res.refreshToken);
      }
      /**
       * ⚠️ 用户需求：机构码**只在注册时填写**。
       * ⇒ 登录时不提交 org，避免把已注册的机构码清空。
       */
      setUser({
        logged: true,
        ...(needOrg ? { org: org.trim().toUpperCase() } : {}),
        email: u?.email ?? email.trim(),
        phone: u?.phone ?? phone.trim(),
        nickname: u?.nickname,
        avatar: u?.avatar,
        /**
         * ⚠️ **后端接入（1111）** —— 登录 / 注册响应里已带密码设置状态，
         *    一并写入，避免设置页显示成「未设置」。
         */
        hasPassword: u?.hasPassword ?? true,
        hasFundPassword: u?.hasFundPassword ?? false,
      });
      /**
       * ⚠️ **2026-11-14 用户反馈：「实名过的账号，登录之后又要实名、又显示没开户」**
       *
       * 根因：`POST /auth/login/password` **只返回 `user`，不返回账户状态**；
       *   而 `store.logout()` 会把 `account.opened` 置 `false`、`openStep` 置 `0`
       *   ⇒ 退出后再登录，本地账户状态永远停在「未开户 · 第 0 步（实名认证）」。
       *
       * ⇒ 登录成功后**必须立即拉一次 `GET /account/status`** 同步真实状态，
       *   否则用户会被要求重复实名（后端还会返 `40302 审核中，请勿重复提交` ⇒ 死循环）。
       */
      await syncAccountStatus();
      // 注册成功后直接进入开户流程（PRD：注册 → 自动进入开户）
      if (mode === 'register') {
        navigation.replace('OpenAccount');
        return;
      }
      close();
    } catch (e) {
      /**
       * ⚠️ **别把编程错误伪装成「网络异常」**（2026-11-13）。
       *
       * 背景：`code.trim is not a function` 这类 `TypeError`
       *   既不是 `ApiError`，也不是网络问题
       *   ⇒ 旧代码统一兜底成「网络异常，请稍后重试」，把用户和排查都带偏了。
       *
       * ⇒ 现在：非 `ApiError` 时展示**真实错误信息**（简短），便于一眼定位；
       *   `ApiError` 仍展示后端业务文案。
       */
      const msg =
        e instanceof api.ApiError
          ? e.message
          : `操作失败：${(e as Error)?.message || String(e)}`;
      showToast(msg);
    } finally {
      setSubmitting(false);
    }
  };

  /** 发送验证码 —— 走真实后端 */
  const sendCode = async () => {
    if (!orgValid || !emailValid || countdown > 0) return;
    setSending(true);
    try {
      /**
       * ⚠️ **后端接入（1111）** —— 场景枚举只认三个值：
       *   `register` / `login` / `resetPassword`。
       */
      const scene = mode === 'register' ? 'register' : mode === 'forgot' ? 'resetPassword' : 'login';
      const r = await api.auth.sendCode(email.trim(), scene);
      setCountdown(r?.resendAfter ?? 60);
      /**
       * ⚠️ **2026-11-15 用户反馈：「获取验证码后不输入验证码也可注册登录」** ——
       *   根因：这里把后端返回的 `testCode` **直接写进了输入框**，
       *   等于「自动填好了验证码」⇒ 用户看起来「没输入验证码也注册成功了」。
       *
       * ⇒ 现在**只提示、不自动填**（用户必须自己从邮箱里读出验证码再填）。
       *
       * ⚠️ 后端测试环境仍会返回 `testCode`（明文）⇒ 仅用于**提示**联调，
       *    正式环境该字段应为空。
       */
      if (r?.testCode) {
        showToast(`验证码已发送：${r.testCode}`);
      } else {
        showToast('验证码已发送');
      }
    } catch (e) {
      const msg =
        e instanceof api.ApiError
          ? e.message
          : `操作失败：${(e as Error)?.message || String(e)}`;
      showToast(msg);
    } finally {
      setSending(false);
    }
  };

  /**
   * ⚠️ **后端接入（1111 新增）** —— 领取测试机构码（`GET /auth/org-code/pick`）。
   *
   * 后端返回 `{ org, list, nextAfterId, unusedTotal }` ⇒ 直接填第一个 `code`。
   * ⚠️ 该接口**不鉴权** ⇒ 注册前也能调。
   *
   * ⚠️⚠️ **2026-11-14 实测缺陷** —— 当前部署（`:89`）上该接口返
   *   `40300 该接口仅在测试环境开放`（**测试环境本身被误判为生产环境**），
   *   其它端口（88 / 90 / 8080 / 80）也全部不可用
   *   ⇒ 注册通道实际已关闭。
   *
   * ⇒ 后端放开后本函数**无需改动**即可自动恢复；
   *   现在给出**可操作的降级提示**（引导手动输入 / 找机构码），
   *   而不是弹一句无信息量的「获取失败」。
   */
  const pickOrgCode = async () => {
    if (pickingOrg) return;
    setPickingOrg(true);
    try {
      const r = await api.auth.pickOrgCodes(0, 1);
      const code = r?.list?.[0]?.code ?? r?.org;
      if (code) {
        setOrg(code.toUpperCase());
        showToast(`已获取机构码：${code}`);
      } else {
        showToast('暂无可用机构码');
      }
    } catch (e) {
      /**
       * ⭐ **降级提示**（2026-11-14）。
       *
       * 后端 `40300 该接口仅在测试环境开放` ⇒ 明确告诉用户**怎么办**，
       * 而不是只说「获取失败」让用户干瞪眼。
       */
      const raw =
        e instanceof api.ApiError ? e.message : `获取失败：${(e as Error)?.message || String(e)}`;
      const msg = /仅在测试环境开放|40300/.test(raw)
        ? '机构码暂不可用（后端未开放测试环境），请手动输入所属机构分配的机构码'
        : raw;
      showToast(msg);
    } finally {
      setPickingOrg(false);
    }
  };

  const title = mode === 'register' ? '注册账户' : mode === 'forgot' ? '重置密码' : '邮箱登录';
  const sub =
    mode === 'register'
      ? '机构客户专属通道 · 设置登录密码完成注册'
      : mode === 'forgot'
        ? '通过邮箱验证码重置登录密码'
        : '机构客户专属通道 · 登录后查看实时行情';
  return (
    <View style={s.mask}>
      {/**
       * 原型 `.mask{ opacity:0 → 1; transition:.25s }`
       * `components.css` L320-321
       */}
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: maskOpacity }]}>
        <Pressable style={s.maskFill} onPress={close} />
      </Animated.View>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={s.wrap}
        pointerEvents="box-none"
      >
        {/**
         * 原型 `.sheet{ transform: translateY(100%) → none; transition: transform .28s }`
         * `components.css` L322
         * —— 登录/注册弹层从**下往上滑出**（用户反馈：现在是瞬间切换）。
         */}
        <Animated.View style={[s.sheetWrap, slide]}>
          <SheetBody
            title={title}
            subtitle={sub}
            bottomInset={insets.bottom}
            /**
             * ⚠️ 用户需求 3：「系统键盘会把输入弹窗覆盖」
             * ⇒ 传入真实键盘高度，把弹层内容区顶上去。
             *   （Android + Modal 下 `KeyboardAvoidingView` 不可靠，见 `useKeyboardHeight`）
             */
            keyboardHeight={keyboardHeight}
          >
          {/* 登录方式切换 —— ⚠️ 「重置密码」模式下不显示 */}
          {mode !== 'register' && mode !== 'forgot' && (
            <View
              style={[
                s.segs,
                {
                  /**
                   * 原型 `components.css` L680-682：`.segs{ background:#F1F3F7 }`
                   * L880：`#app[data-theme=dark] :is(.pk-s,.pk-t){ background:#18223A }`
                   */
                  backgroundColor: colors.isDark ? '#18223A' : '#F1F3F7',
                },
              ]}
            >
              {(
                [
                  { label: '密码登录', value: 'password' as const },
                  { label: '验证码登录', value: 'code' as const },
                ]
              ).map((o) => {
                const active = o.value === mode;
                return (
                  <ScalePressable
                    key={o.value}
                    onPress={() => setMode(o.value)}
                    scale={0.96}
                    duration={100}
                    style={[
                      s.segItem,
                      active && {
                        backgroundColor: colors.card,
                        /**
                         * 原型 `.segs span.on{ background:#fff; color:var(--ink);
                         *                         box-shadow:var(--sh1); font-weight:600 }`
                         *
                         * ⚠️ **必须用 `boxShadow`** —— legacy `shadow*` + `elevation`
                         *    在 Android 上会渲染成系统黑色阴影（用户实测反馈）。
                         */
                        boxShadow: cardShadowCss(colors.isDark),
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: active ? colors.t1 : '#677085',
                        fontSize: 12,
                        fontWeight: active ? '600' : '400',
                      }}
                    >
                      {o.label}
                    </Text>
                  </ScalePressable>
                );
              })}
            </View>
          )}

          {/**
           * 机构码 —— ⚠️ 用户需求：**只在注册时显示**，登录（密码/验证码）不需要。
           *
           * ⚠️ **后端接入（1111 新增）** —— `GET /auth/org-code/pick`
           *   可领取 / 预览测试机构码 ⇒ 注册页提供「获取」入口（免去手抄）。
           */}
          {needOrg && (
            <View style={[s.fi, { borderBottomColor: '#EEEEEE' }]}>
              <Text style={[s.fiLabel, { fontSize: 14.5 * fontScale }]}>
                机构码
              </Text>
              <TextInput
                value={org}
                onChangeText={(t) => setOrg(t.toUpperCase())}
                placeholder="请输入机构码"
                placeholderTextColor={colors.t3}
                maxLength={12}
                autoCapitalize="characters"
                autoCorrect={false}
                style={[
                  s.fiInput,
                  {
                    color: orgValid || !org ? colors.t1 : '#E5484D',
                    fontSize: 14.5 * fontScale,
                  },
                ]}
              />
              <ScalePressable
                onPress={pickOrgCode}
                disabled={pickingOrg}
                scale={0.9}
                hitSlop={8}
              >
                <Text
                  style={{
                    color: pickingOrg ? colors.t3 : colors.ac,
                    fontSize: FONT_SIZE.body * fontScale,
                  }}
                >
                  {pickingOrg ? '获取中…' : '获取'}
                </Text>
              </ScalePressable>
            </View>
          )}

          {/* 邮箱 */}
          <View style={[s.fi, { borderBottomColor: '#EEEEEE' }]}>
            <Text style={[s.fiLabel, { fontSize: 14.5 * fontScale }]}>
              邮箱
            </Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="请输入邮箱地址"
              placeholderTextColor={colors.t3}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              style={[
                s.fiInput,
                {
                  color: emailValid || !email ? colors.t1 : '#E5484D',
                  fontSize: 14.5 * fontScale,
                },
              ]}
            />
          </View>

          {/* 验证码（验证码登录 / 注册 / 重置密码） */}
          {(mode === 'code' || mode === 'register' || mode === 'forgot') && (
            <View style={[s.fi, { borderBottomColor: '#EEEEEE' }]}>
              <Text style={[s.fiLabel, { fontSize: 14.5 * fontScale }]}>
                验证码
              </Text>
              <TextInput
                value={code}
                onChangeText={setCode}
                placeholder="6位邮箱验证码"
                placeholderTextColor={colors.t3}
                keyboardType="number-pad"
                maxLength={6}
                style={[
                  s.fiInput,
                  { color: colors.t1, fontSize: 14.5 * fontScale },
                ]}
              />
              <ScalePressable
                onPress={sendCode}
                disabled={countdown > 0 || sending}
                scale={0.9}
                hitSlop={8}
              >
                <Text
                  style={{
                    color: countdown > 0 || sending ? colors.t3 : colors.ac,
                    fontSize: FONT_SIZE.body * fontScale,
                  }}
                >
                  {sending ? '发送中…' : countdown > 0 ? `${countdown}s` : '获取验证码'}
                </Text>
              </ScalePressable>
            </View>
          )}

          {/* 密码 —— ⚠️ 验证码登录不需要密码 */}
          {mode !== 'code' && (
            <View style={[s.fi, { borderBottomColor: '#EEEEEE' }]}>
              <Text style={[s.fiLabel, { fontSize: 14.5 * fontScale }]}>
                {mode === 'forgot' ? '新密码' : '密码'}
              </Text>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder={
                  mode === 'register' || mode === 'forgot'
                    ? '8~20位，含字母和数字'
                    : '请输入登录密码'
                }
                placeholderTextColor={colors.t3}
                maxLength={20}
                secureTextEntry={!showPw}
                autoCapitalize="none"
                style={[
                  s.fiInput,
                  { color: colors.t1, fontSize: 14.5 * fontScale },
                ]}
              />
              <ScalePressable onPress={() => setShowPw((v) => !v)} scale={0.9} hitSlop={8}>
                {showPw ? (
                  <隐藏密码 size={20} color={colors.t3} />
                ) : (
                  <显示密码 size={20} color={colors.t3} />
                )}
              </ScalePressable>
            </View>
          )}

          {/* 密码强度（原型 `.pwm`）—— 复用 `forms.tsx` 的 `PasswordMeter` */}
          {(mode === 'register' || mode === 'forgot') && (
            <PasswordMeter
              score={pwStrength(password) as 0 | 1 | 2 | 3}
              empty={!password}
            />
          )}

          {/* 确认密码 */}
          {(mode === 'register' || mode === 'forgot') && (
            <View style={[s.fi, { borderBottomColor: '#EEEEEE' }]}>
              <Text style={[s.fiLabel, { fontSize: 14.5 * fontScale }]}>
                确认密码
              </Text>
              <TextInput
                value={confirmPw}
                onChangeText={setConfirmPw}
                placeholder="再次输入密码"
                placeholderTextColor={colors.t3}
                maxLength={20}
                secureTextEntry={!showConfirmPw}
                autoCapitalize="none"
                style={[
                  s.fiInput,
                  {
                    color: confirmPw && confirmPw !== password ? '#E5484D' : colors.t1,
                    fontSize: 14.5 * fontScale,
                  },
                ]}
              />
              <ScalePressable onPress={() => setShowConfirmPw((v) => !v)} scale={0.9} hitSlop={8}>
                {showConfirmPw ? (
                  <隐藏密码 size={20} color={colors.t3} />
                ) : (
                  <显示密码 size={20} color={colors.t3} />
                )}
              </ScalePressable>
            </View>
          )}

          {/* 忘记密码 —— ⚠️ **后端接入（1111）**：进入「重置密码」模式 */}
          {mode === 'password' && (
            <ScalePressable onPress={() => setMode('forgot')} scale={0.96} style={s.forgot} hitSlop={8}>
              <Text style={{ color: '#8A93A3', fontSize: 12 * fontScale }}>
                忘记密码
              </Text>
            </ScalePressable>
          )}

          {/* 返回登录 —— ⚠️ 对应原型 `openForgot()` 底部「返回登录」 */}
          {mode === 'forgot' && (
            <ScalePressable onPress={() => setMode('password')} scale={0.96} style={s.forgot} hitSlop={8}>
              <Text style={{ color: colors.ac, fontSize: 12 * fontScale }}>
                返回登录
              </Text>
            </ScalePressable>
          )}

          {/* 协议 */}
          <ScalePressable onPress={() => setAgreed((v) => !v)} scale={0.98} style={s.agree}>
            <View
              style={[
                s.checkbox,
                {
                  borderColor: agreed ? colors.ac : colors.line,
                  backgroundColor: agreed ? colors.ac : 'transparent',
                },
              ]}
            >
              {agreed && (
                <Text style={{ color: '#FFFFFF', fontSize: 11, lineHeight: 14 }}>✓</Text>
              )}
            </View>
            <Text style={{ color: colors.t3, fontSize: FONT_SIZE.caption * fontScale, flex: 1 }}>
              我已阅读并同意
              <Text style={{ color: colors.ac }}>《用户协议》</Text>
              <Text style={{ color: colors.ac }}>《隐私政策》</Text>
            </Text>
          </ScalePressable>

          {/* 主按钮 */}
          <ScalePressable
            onPress={submit}
            disabled={!canSubmit || submitting}
            scale={0.97}
            duration={120}
            style={[
              s.primaryBtn,
              {
                backgroundColor: colors.ac,
                opacity: canSubmit && !submitting ? 1 : 0.45,
                /**
                 * ⚠️ **必须用 `boxShadow`** —— legacy `shadow*` + `elevation`
                 *    在 Android 上会渲染成系统黑色阴影（用户实测反馈）。
                 */
                boxShadow: canSubmit ? glowShadowCss(colors.glow, 6, 14) : 'none',
              },
            ]}
          >
            <Text style={[s.primaryText, { color: colors.card }]}>
              {submitting
                ? '处理中…'
                : mode === 'register'
                  ? '注册并登录'
                  : mode === 'forgot'
                    ? '重置密码'
                    : '登录'}
            </Text>
          </ScalePressable>

          {/* 切换注册 / 登录 —— ⚠️「重置密码」模式下不显示 */}
          {mode !== 'forgot' && (
            <ScalePressable
              onPress={() => setMode(mode === 'register' ? 'password' : 'register')}
              scale={0.98}
              style={s.switchRow}
            >
              <Text style={{ color: colors.t3, fontSize: FONT_SIZE.body * fontScale }}>
                {mode === 'register' ? '已有账户？' : '还没有账户？'}
                <Text style={{ color: colors.ac, fontWeight: '600' }}>
                  {mode === 'register' ? '立即登录' : '立即注册'}
                </Text>
              </Text>
            </ScalePressable>
          )}

          {/**
           * ⚠️ 用户需求：删除「机构码 4~12 位字母或数字（如 HS8888），验证码 123456」这句提示。
           *    （验证码演示提示仍保留在验证码按钮自身的文案里。）
           */}
        </SheetBody>
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

const s = StyleSheet.create({
  /**
   * ⚠️ 根容器**不能**自带半透明黑底 ——
   *    否则遮罩层（`Animated.View` + `maskFill`）的淡入动效看不出来，
   *    且用户需求 14 要求「弹窗时**保留底层页面背景**」，
   *    故根容器透明，遮罩由内部 `maskFill` 提供。
   */
  mask: { flex: 1, justifyContent: 'flex-end' },
  maskFill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  wrap: { width: '100%', maxHeight: '92%' },
  /** 弹层容器（配合 `useSheetSlide` 做自下而上滑入） */
  sheetWrap: { width: '100%' },
  /**
   * 原型 `components.css` L680-682（`.segs`）+ L871（`.pk-t`）：
   *   `.segs{ display:flex; background:#F1F3F7; border-radius:8px; padding:2px; flex:none }`
   *   `.pk-t{ display:flex; gap:2px; margin:10px 0 4px; padding:2px; border-radius:9px; background:#F1F3F7 }`
   *   `#app[data-theme=dark] :is(.pk-s,.pk-t){ background:#18223A }`
   *
   * 登录/注册弹层复用 `.segs.lgm`，最终态：**容器圆角 8、背景 #F1F3F7、内边距 2、
   * 上边距 10、下边距 4**。
   */
  segs: {
    flexDirection: 'row',
    borderRadius: 8,
    padding: 2,
    marginTop: 10,
    marginBottom: 4,
  },
  /**
   * 原型 `.segs span{ padding:4px 10px; font-size:12px; border-radius:6px; color:#677085 }`
   * `.segs span.on{ background:#fff; color:var(--ink); box-shadow:var(--sh1); font-weight:600 }`
   */
  segItem: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 6,
  },
  /**
   * 原型 `components.css` L319 / L507：
   *   `.fi{ display:flex; align-items:center; height:52px; border-bottom:1px solid #eee; gap:10px; font-size:16px }`
   *   `.fi{ font-size:14.5px } .fi input{ font-size:14.5px }`
   * 标签：`<span style="width:64px;color:#8A93A3">机构码</span>` —— 固定灰，不随主题变化。
   */
  fi: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 52,
    borderBottomWidth: 1,
    gap: 10,
  },
  /** 标签色固定 `#8A93A3`（原型硬编码），不随主题变化 */
  fiLabel: { width: 64, color: '#8A93A3' },
  fiInput: { flex: 1, padding: 0, outlineWidth: 0 },
  /** 原型 `font-size:12px; margin-top:10px`，色 `#8A93A3` */
  forgot: { alignSelf: 'flex-end', paddingVertical: 10, fontSize: 12, color: '#8A93A3' },
  agree: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 14 },
  checkbox: {
    width: 16,
    height: 16,
    borderRadius: 3,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** 原型 `.pbtn{ display:block; margin:24px 16px; height:44px; width:calc(100% - 32px); border-radius:24px }` */
  primaryBtn: {
    marginTop: 18,
    height: 44,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    alignSelf: 'stretch',
  },
  primaryText: { fontSize: 15.5, fontWeight: '600' },
  switchRow: { alignItems: 'center', marginTop: 14 },
});
