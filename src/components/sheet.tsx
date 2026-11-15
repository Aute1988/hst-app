/**
 * 底部弹层 —— 对应原型 `.mask` / `.sheet`
 *
 * 原型定义：
 *   .mask  { opacity: 0 → 1; transition: .25s; pointer-events }
 *   .sheet { transform: translateY(100%) → none; transition: transform .28s;
 *            border-radius: 16px 16px 0 0; padding: 20px 20px (24px + safe-area) }
 *   .sheet h3   { font-size:20px; text-align:center; margin-bottom:6px }
 *   .sheet .sub2{ text-align:center; color:#999; font-size:13px; margin-bottom:18px }
 *
 * 这里用 Modal + 自绘遮罩 + Animated 实现完全一致的过渡曲线。
 */
import React from 'react';
import {
  View,
  Text,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Animated,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import { FONT_SIZE } from '../theme/tokens';
import { glowShadowCss } from '../theme/shadows';
import { useMaskFade, useSheetSlide } from '../hooks/useAnimations';
import { useKeyboardHeight } from '../hooks/useKeyboardHeight';
import { ToastHost } from './toast';
import { ScalePressable } from './press';

/** 弹层内容（不含遮罩与 Modal） */
export function SheetBody({
  title,
  subtitle,
  children,
  scrollable = true,
  bottomInset,
  /** 标题左侧的返回箭头（对应原型 `.pk-bk` / `.ts-bk`） */
  onBack,
  /**
   * ⚠️ **键盘避让高度**（px）—— 由 `useKeyboardHeight()` 提供。
   *
   * 背景（用户反馈「系统键盘把输入弹窗覆盖」）：
   *   `KeyboardAvoidingView` 在 Android + `Modal` 场景下拿不到可靠键盘高度，
   *   且 `behavior='padding'` 会让**整个弹层**上移（而非内容避开键盘）。
   *   ⇒ 改为直接读取键盘事件高度，把弹层**内容区**顶上去。
   */
  keyboardHeight = 0,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  scrollable?: boolean;
  bottomInset?: number;
  onBack?: () => void;
  keyboardHeight?: number;
}) {
  const { colors, fontScale } = useTheme();

  const body = (
    <>
      <View style={s.titleRow}>
        {onBack ? (
          <ScalePressable
            onPress={onBack}
            scale={0.88}
            duration={150}
            hitSlop={10}
            style={s.backBtn}
          >
            <Text style={[s.backText, { color: '#8A93A3', fontSize: 26 * fontScale }]}>‹</Text>
          </ScalePressable>
        ) : null}
        <Text style={[s.title, { color: colors.t1, fontSize: 20 * fontScale }]}>{title}</Text>
      </View>
      {subtitle ? (
        <Text style={[s.sub2, { color: '#999999', fontSize: 13 * fontScale }]}>{subtitle}</Text>
      ) : null}
      {children}
    </>
  );

  return (
    <View
      style={[
        s.sheet,
        {
          backgroundColor: colors.card,
          paddingBottom: (bottomInset ?? 0) + 24,
        },
      ]}
    >
      {scrollable ? (
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          /**
           * ⚠️ 键盘避让的留白放在 **ScrollView 内容区**（而不是容器 paddingBottom）——
           *   这样键盘弹出时输入框能被顶上来，且仍可继续滚动到底部。
           */
          contentContainerStyle={[s.scrollContent, { paddingBottom: 8 + keyboardHeight }]}
        >
          {body}
        </ScrollView>
      ) : (
        <View style={{ paddingBottom: keyboardHeight }}>{body}</View>
      )}
    </View>
  );
}

export function Sheet({
  visible,
  onClose,
  title,
  subtitle,
  children,
  maxHeight = '90%',
  scrollable = true,
  onBack,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxHeight?: number | `${number}%`;
  scrollable?: boolean;
  onBack?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const maskOpacity = useMaskFade(visible, 250);
  const slide = useSheetSlide(visible, 280);
  /**
   * ⚠️ 键盘避让 —— 见 `useKeyboardHeight` 的说明。
   * Android + `Modal` 场景下 `KeyboardAvoidingView` 不可靠，改用真实键盘高度。
   */
  const keyboardHeight = useKeyboardHeight();

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <View style={s.root}>
        {/* 遮罩（对应原型 `.mask`） */}
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: maskOpacity }]}>
          <Pressable style={s.maskFill} onPress={onClose} />
        </Animated.View>

        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={[s.wrap, { maxHeight }]}
          pointerEvents="box-none"
        >
          <Animated.View style={[s.sheetWrap, slide]}>
            <SheetBody
              title={title}
              subtitle={subtitle}
              scrollable={scrollable}
              bottomInset={insets.bottom}
              keyboardHeight={keyboardHeight}
              onBack={onBack}
            >
              {children}
            </SheetBody>
          </Animated.View>
        </KeyboardAvoidingView>

        {/* ⭐ 2026-11-15：Toast 渲染在 Modal 内部、且是**最后一个子节点** ——
            1) Android Dialog / iOS presented VC 是独立窗口 ⇒ Modal 外的 Toast 会被遮住；
            2) RN 里后渲染的兄弟节点在上层 ⇒ 放最后才能盖住遮罩和弹层。 */}
        <ToastHost modal />
      </View>
    </Modal>
  );
}

/** 弹层内的主按钮（对应原型 `.pbtn` 渐变） */
export function SheetButton({
  label,
  onPress,
  disabled,
  tone = 'primary',
}: {
  label: string;
  onPress?: () => void;
  disabled?: boolean;
  tone?: 'primary' | 'muted';
}) {
  const { colors } = useTheme();
  const bg = tone === 'primary' ? colors.ac : colors.isDark ? '#18223A' : '#F1F3F7';
  const fg = tone === 'primary' ? '#FFFFFF' : colors.t1;
  return (
    <ScalePressable
      onPress={disabled ? undefined : onPress}
      scale={0.97}
      duration={120}
      style={[
        s.primaryBtn,
        {
          backgroundColor: bg,
          opacity: disabled ? 0.45 : 1,
          /**
           * ⚠️ **必须用 `boxShadow`** —— legacy `shadow*` 在 Android 上不生效
           *    （`shadowColor` 被忽略），会渲染成**黑色**阴影。
           */
          boxShadow: tone === 'primary' ? glowShadowCss(colors.glow, 6, 14) : 'none',
        },
      ]}
    >
      <Text style={[s.primaryText, { color: fg }]}>{label}</Text>
    </ScalePressable>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  maskFill: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  wrap: { width: '100%' },
  sheetWrap: { width: '100%' },
  sheet: {
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  scrollContent: { paddingBottom: 8 },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  title: { textAlign: 'center', fontWeight: '700' },
  backBtn: {
    position: 'absolute',
    left: -6,
    top: -4,
    width: 30,
    height: 32,
    justifyContent: 'center',
  },
  backText: { lineHeight: 26 },
  sub2: { textAlign: 'center', marginBottom: 18 },
  primaryBtn: {
    marginTop: 18,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { fontSize: FONT_SIZE.bodyLg, fontWeight: '600' },
});
