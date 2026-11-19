/**
 * 按压反馈容器 —— 统一封装原型中的 `:active { transform: scale(...) / translateY(...) }`
 *
 * 原型中大量可点元素都有按压反馈：
 *   .chip:active   scale(.96)
 *   .gi:active     scale(.94)
 *   .icard:active  translateY(1px) scale(.98)
 *   .srow:active   translateY(1px) scale(.98)
 *   .ts-step i:active scale(.92)
 *   .ts-ob div:active opacity .6
 *   .fact button:active / .fbtn:active / .mini:active  translateY(1px)
 *   .eye:active    scale(.9)
 *
 * 由于 React Hook 不可在 `.map()` 回调内调用，这里用小组件承载 Hook，
 * 保证「每个列表项」都有独立的按压状态。
 */
import React, { useCallback, useMemo, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

/** 创建稳定的 Animated.Value（惰性初始化，只创建一次） */
function useAnimValue(initial: number): Animated.Value {
  const [v] = useState(() => new Animated.Value(initial));
  return v;
}

/* ------------------------------------------------------------------ *
 * 缩放型按压
 * ------------------------------------------------------------------ */
export function ScalePressable({
  children,
  onPress,
  scale = 0.96,
  duration = 100,
  /** 按下时额外的 Y 位移（原型 `translateY(1px)`） */
  translateY = 0,
  style,
  disabled,
  hitSlop,
  accessibilityRole,
  accessibilityLabel,
  /** 按下时额外的背景等样式 */
  pressedStyle,
  /** 按下时覆盖的背景色（对应原型 `.srow:active { background:#fafafa }`） */
  pressedBackground,
  /** 测试 ID（Web 端映射为 `data-testid`） */
  testID,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  /** 按下时的缩放比例 */
  scale?: number;
  /** 过渡时长（ms） */
  duration?: number;
  /** 按下时的 Y 位移（px），原型中多为 1 */
  translateY?: number;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
  hitSlop?: number;
  accessibilityRole?: 'tab' | 'button' | 'link' | 'none';
  accessibilityLabel?: string;
  pressedStyle?: StyleProp<ViewStyle>;
  pressedBackground?: string;
  testID?: string;
}) {
  const value = useAnimValue(0);

  const onPressIn = useCallback(() => {
    Animated.timing(value, {
      toValue: 1,
      duration,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [duration, value]);

  const onPressOut = useCallback(() => {
    Animated.timing(value, {
      toValue: 0,
      duration,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [duration, value]);

  const animStyle = useMemo(
    () => ({
      transform: [
        {
          scale: value.interpolate({ inputRange: [0, 1], outputRange: [1, scale] }),
        },
        ...(translateY
          ? [
              {
                translateY: value.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0, translateY],
                }),
              },
            ]
          : []),
      ],
    }),
    [scale, translateY, value],
  );

  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      disabled={disabled}
      hitSlop={hitSlop}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      style={({ pressed }) => [
        style,
        pressed && pressedStyle,
        pressed && pressedBackground ? { backgroundColor: pressedBackground } : null,
        animStyle,
      ]}
    >
      {children}
    </Pressable>
  );
}

/* ------------------------------------------------------------------ *
 * 透明度型按压 —— 对应原型 `.ts-ob div:active { opacity:.6 }`
 * ------------------------------------------------------------------ */
export function FadePressable({
  children,
  onPress,
  style,
  disabled,
  hitSlop,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
  hitSlop?: number;
}) {
  const value = useAnimValue(1);

  const onPressIn = useCallback(() => {
    Animated.timing(value, {
      toValue: 0.6,
      duration: 120,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [value]);

  const onPressOut = useCallback(() => {
    Animated.timing(value, {
      toValue: 1,
      duration: 120,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [value]);

  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      disabled={disabled}
      hitSlop={hitSlop}
      style={style}
    >
      {/**
       * 原型 `.ts-ob div:active { opacity:.6 }` —— 只改透明度，不改位移。
       * `flex:1` 保证内层铺满 Pressable，避免在 flex 容器中内容不撑满。
       */}
      <Animated.View style={{ opacity: value, flex: 1 }}>{children}</Animated.View>
    </Pressable>
  );
}

/* ------------------------------------------------------------------ *
 * 位移型按压 —— 对应原型
 *   `.fact button:active, .fbtn:active, .mini:active { transform: translateY(1px) }`
 * ------------------------------------------------------------------ */
export function ShiftPressable({
  children,
  onPress,
  style,
  disabled,
  hitSlop,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
  hitSlop?: number;
}) {
  const value = useAnimValue(0);

  const onPressIn = useCallback(() => {
    Animated.timing(value, {
      toValue: 1,
      duration: 100,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [value]);

  const onPressOut = useCallback(() => {
    Animated.timing(value, {
      toValue: 0,
      duration: 100,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [value]);

  const animStyle = useMemo(
    () => ({
      transform: [
        { translateY: value.interpolate({ inputRange: [0, 1], outputRange: [0, 1] }) },
      ],
    }),
    [value],
  );

  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      disabled={disabled}
      hitSlop={hitSlop}
      /**
       * 原型 `.fact button:active, .fbtn:active, .mini:active { transform: translateY(1px) }`
       * —— **只有位移，没有透明度变化**，故此处不叠加 `opacity:0.9`。
       */
      style={[style, animStyle]}
    >
      {children}
    </Pressable>
  );
}