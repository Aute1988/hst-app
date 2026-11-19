/**
 * 确认弹窗 —— 对应原型 `.confirm` / `.dlg` 风格（居中对话框）
 *
 * 用户需求 10：战略配售「认购 / 取消认购」需要二次确认：
 *   - 认购   → 「是否确定确认订购？」  按钮：确定 / 取消
 *   - 取消认购 → 「是否确定取消认购？」  按钮：确定 / 取消
 *
 * 设计：
 *   - 遮罩 + 居中卡片（`Modal` + `transparent`）
 *   - 标题（18px/700）、正文（14px/#666）、底部两枚按钮
 *   - 「确定」用主题强调色，「取消」用弱色描边
 */
import React from 'react';
import {
  View,
  Text,
  Modal,
  Pressable,
  StyleSheet,
  Animated,
} from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { elevatedShadowCss } from '../theme/shadows';
import { useMaskFade } from '../hooks/useAnimations';
import { ScalePressable } from './press';
import { ToastHost } from './toast';

export function ConfirmDialog({
  visible,
  title,
  message,
  confirmText = '确定',
  cancelText = '取消',
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  title: string;
  message?: string;
  confirmText?: string;
  cancelText?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { colors, fontScale } = useTheme();
  const maskOpacity = useMaskFade(visible, 200);

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onCancel}>
      <View style={s.root}>
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: maskOpacity }]}>
          <Pressable style={s.maskFill} onPress={onCancel} />
        </Animated.View>

        <View style={s.center} pointerEvents="box-none">
          <View
            style={[
              s.card,
              {
                backgroundColor: colors.card,
                borderColor: colors.line,
                boxShadow: elevatedShadowCss(colors.isDark),
              },
            ]}
          >
            <Text
              style={{
                color: colors.t1,
                fontSize: 17 * fontScale,
                fontWeight: '700',
                textAlign: 'center',
              }}
            >
              {title}
            </Text>

            {message ? (
              <Text
                style={{
                  color: colors.t3,
                  fontSize: 14 * fontScale,
                  textAlign: 'center',
                  marginTop: 10,
                  lineHeight: 21,
                }}
              >
                {message}
              </Text>
            ) : null}

            <View style={s.actions}>
              <ScalePressable
                onPress={onCancel}
                scale={0.97}
                duration={120}
                style={[
                  s.btn,
                  {
                    backgroundColor: colors.isDark ? '#18223A' : '#F1F3F7',
                  },
                ]}
              >
                <Text style={{ color: colors.t2, fontSize: 14.5 * fontScale, fontWeight: '500' }}>
                  {cancelText}
                </Text>
              </ScalePressable>

              <ScalePressable
                onPress={onConfirm}
                scale={0.97}
                duration={120}
                style={[s.btn, { backgroundColor: colors.ac }]}
              >
                <Text style={{ color: '#FFFFFF', fontSize: 14.5 * fontScale, fontWeight: '600' }}>
                  {confirmText}
                </Text>
              </ScalePressable>
            </View>
          </View>
        </View>

        {/* ⭐ 2026-11-15：Toast 渲染在 Modal 内部、且是**最后一个子节点** ——
            1) Android Dialog / iOS presented VC 是独立窗口 ⇒ Modal 外的 Toast 会被遮住；
            2) RN 里后渲染的兄弟节点在上层 ⇒ 放最后才能盖住遮罩和对话框。 */}
        <ToastHost modal />
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, justifyContent: 'center' },
  maskFill: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  center: { alignItems: 'center', paddingHorizontal: 40 },
  card: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 18,
    /**
     * ⚠️ **不要**用 legacy `shadow*` / `elevation` ——
     *    Android 上 `elevation` 会渲染成系统黑色阴影（用户实测反馈）。
     *    阴影由调用方注入 `boxShadow`。
     */
  },
  actions: { flexDirection: 'row', gap: 10, marginTop: 22 },
  btn: {
    flex: 1,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
