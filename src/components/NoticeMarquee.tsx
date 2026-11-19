/**
 * 通知跑马灯 —— 顶部滚动提示条
 *
 * ⚠️ **2026-11-20 新增** —— 资金存入页顶部的温馨提示。
 *
 * ## 为什么要单独做一个组件
 *
 * 现有的 `Ticker`（`src/components/market.tsx`）是**行情专用**的：
 * 依赖 `QUOTES` / `useLivePriceMap`、按涨跌幅配色、带指数卡结构
 * ⇒ 无法复用来显示纯文本提示。
 *
 * ⇒ 这里做一个**通用文本跑马灯**：
 *   - 纯文本单行，横向无缝循环；
 *   - 文字**一屏放得下**时**静止**（不滚动）—— 避免「短句也在动」的廉价感；
 *   - 主题色跟随 `useTheme()`。
 *
 * ## 无缝循环原理
 *
 * 与行情跑马灯一致（原型 `@keyframes tk { to { transform:translateX(-50%) } }`）：
 * 渲染**两份**完全相同的内容，位移量 = 「一份宽度 + 间隙」⇒ 无缝衔接。
 *
 * ```
 * │ copy1 (宽 W) │ gap G │ copy2 (宽 W) │   ← 总宽 2W + G
 * └──────────── 位移 -P = -(W+G) ────────────┘
 * ```
 * 位移 -P 后 copy2 正好落在 copy1 的起点 ⇒ 视觉上完全连续。
 *
 * ⚠️ 位移量必须用**实测宽度**（`onLayout`），
 *    不能用「文本长度 × 字号」估算（中文 / 英文 / 数字混排误差很大）。
 */
import React, { useCallback, useState } from 'react';
import { View, Text, Animated, StyleSheet, Platform } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { useMarquee } from '../hooks/useAnimations';

/** 跑马灯条高度 */
const BAR_H = 32;

/** 两份副本之间的间距（让「接缝」看起来是有意的留白，而不是文字被切断） */
const COPY_GAP = 40;

/** 条内左右留白 */
const PAD_X = 12;

/** 左侧圆点 + 间距 */
const DOT_W = 5;
const DOT_GAP = 8;

export function NoticeMarquee({
  text,
  /** 文字颜色；不传用主题次要色 */
  color,
  /** 底色；不传用主题浅底 */
  backgroundColor,
  /** 左侧圆点颜色；不传用主题强调色 */
  dotColor,
}: {
  text: string;
  color?: string;
  backgroundColor?: string;
  dotColor?: string;
}) {
  const { colors, fontScale } = useTheme();

  /**
   * 文本的**自然宽度**（未被容器截断的真实宽度）。
   *
   * ⚠️ **必须用脱离布局流的元素测量** ——
   *   `Text` 带 `numberOfLines={1}` 时，在有宽度约束的容器里会被**截断**；
   *   量到的是「截断后的宽度」⇒ 永远判断不出「需要滚动」⇒ 跑马灯不会动。
   *
   * ⇒ 这里用一个 `position: 'absolute'` + `left: -9999` 的**离屏测量副本**：
   *   - 绝对定位 ⇒ 不参与正常布局，**不受父容器宽度约束**；
   *   - `left: -9999` ⇒ 移出可视区，不会被看到。
   */
  const [textW, setTextW] = useState(0);

  const measure = useCallback((w: number) => {
    if (w <= 0) return;
    /** 死区过滤 —— 避免字体加载完成后的微调导致动画重启 */
    setTextW((prev) => (Math.abs(prev - w) < 4 ? prev : w));
  }, []);

  /** 跑马灯条自身的宽度（可视宽度） */
  const [barW, setBarW] = useState(0);

  /**
   * ⚠️ **文字够长才滚动**。
   *
   * 可视宽度要扣掉：左圆点（5 + 8 间距）+ 左右留白（12 × 2）。
   */
  const RESERVED = PAD_X * 2 + DOT_W + DOT_GAP;
  const needScroll = barW > 0 && textW > 0 && textW > barW - RESERVED;

  /**
   * 一个完整循环的位移量 = 一份宽度 + 间隙。
   * 速度：每秒约 30px（与行情跑马灯观感一致）。
   */
  const period = textW + COPY_GAP;
  const duration = needScroll ? Math.max(6000, Math.round((period / 30) * 1000)) : 0;
  const marquee = useMarquee(duration, needScroll ? period : 0);

  /**
   * ⚠️ **文字颜色** —— 暗色主题**不能用 `colors.t2`**。
   *
   * 暗夜主题的 `t2` 仍是 `#666666`（原型 `design-tokens.css` 只覆盖了
   * `--t1` / `--card` / `--line`，`--t2` 保持 `:root` 的 `#666`）
   * ⇒ `#666` 打在 `#0F1729` 的深色底上**几乎看不见**。
   *
   * ⇒ 对齐行情跑马灯（`src/components/market.tsx`）的做法：
   *   浅色主题 → `#6B7486`；深色主题 → `rgba(255,255,255,0.75)`。
   */
  const fg = color ?? (colors.isDark ? 'rgba(255,255,255,0.78)' : '#6B7486');
  /**
   * ⚠️ **注意括号** —— `??` 与 `?:` 混用必须加括号，
   *   否则 `backgroundColor ?? colors.isDark ? a : b` 会被解析成
   *   `(backgroundColor ?? colors.isDark) ? a : b`
   *   ⇒ 传了 `backgroundColor` 时会**忽略它**，直接返回深色底。
   */
  const bg = backgroundColor ?? (colors.isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.03)');
  const dot = dotColor ?? colors.ac;

  const textStyle = { color: fg, fontSize: 12 * fontScale };

  return (
    <View
      style={[s.bar, { backgroundColor: bg }]}
      onLayout={(e) => setBarW(e.nativeEvent.layout.width)}
    >
      {/**
       * ⚠️ **离屏测量副本** —— 只为拿「自然宽度」，不参与布局、不可见。
       */}
      <View style={s.measure} pointerEvents="none">
        <Text
          onLayout={(e) => measure(e.nativeEvent.layout.width)}
          style={[s.text, textStyle]}
        >
          {text}
        </Text>
      </View>

      {/**
       * ⚠️ **滚动态** —— 两份副本 + 间隙，横向平移。
       */}
      {needScroll ? (
        <Animated.View style={[s.inner, marquee]}>
          <View style={s.copy}>
            <Text numberOfLines={1} style={[s.text, textStyle]}>
              {text}
            </Text>
          </View>
          <View style={[s.copy, s.copyGap]}>
            <Text numberOfLines={1} style={[s.text, textStyle]}>
              {text}
            </Text>
          </View>
        </Animated.View>
      ) : (
        /**
         * ⚠️ **静止态** —— 圆点 + 文字，左对齐（贴左留白）。
         */
        <View style={s.inner}>
          <View style={[s.dot, { backgroundColor: dot }]} />
          <Text numberOfLines={1} style={[s.text, textStyle]}>
            {text}
          </Text>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  bar: {
    height: BAR_H,
    justifyContent: 'center',
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: PAD_X,
    paddingRight: PAD_X,
    ...(Platform.OS === 'web'
      ? ({
          /**
           * ⚠️ **左右边缘渐隐遮罩** —— 原型 `.ticker` 用
           *   `mask-image: linear-gradient(90deg,transparent,#000 8%,#000 92%,transparent)`。
           *
           * ⚠️ 遮罩必须加在**条容器**上（而不是单个 `Text` 上）——
           *   加在 Text 上会让**每份副本**各自淡入一次 ⇒ 滚动时接缝处出现「忽明忽暗」。
           *   加在容器上则是「内容从条的两端淡出」，与原型一致。
           *
           * RN 核心样式不支持 `maskImage`，但 RNW 会把未知属性透传到 DOM，
           * 故此处用类型断言注入 —— Web 端 1:1 还原，Native 端静默忽略。
           */
          maskImage:
            'linear-gradient(90deg,transparent,#000 6%,#000 94%,transparent)',
          WebkitMaskImage:
            'linear-gradient(90deg,transparent,#000 6%,#000 94%,transparent)',
        } as object)
      : null),
  },
  inner: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  copy: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  /** 第二份副本的左间隙（构成一个完整循环的位移量） */
  copyGap: {
    marginLeft: COPY_GAP,
  },
  /**
   * ⚠️ **离屏测量容器** —— 绝对定位到视口外。
   * 绝对定位 ⇒ 不受父容器宽度约束 ⇒ 量到的是文本的自然宽度。
   */
  measure: {
    position: 'absolute',
    left: -9999,
    top: 0,
    flexDirection: 'row',
  },
  dot: {
    width: DOT_W,
    height: DOT_W,
    borderRadius: DOT_W / 2,
    marginRight: DOT_GAP,
  },
  text: {
    fontWeight: '500',
  },
});
