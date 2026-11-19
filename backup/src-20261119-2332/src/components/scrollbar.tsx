/**
 * 细滚动条 —— 等价实现原型 `样式/components.css` L749-758 的滚动条规则
 *
 * ```css
 * #app *{scrollbar-width:thin;scrollbar-color:color-mix(in srgb,var(--ac) 45%,transparent) transparent}
 * #app ::-webkit-scrollbar{width:4px;height:4px;background:transparent}
 * #app ::-webkit-scrollbar-track{background:transparent}
 * #app ::-webkit-scrollbar-thumb{border-radius:4px;background:color-mix(in srgb,var(--ac) 45%,transparent)}
 * #app ::-webkit-scrollbar-button,#app ::-webkit-scrollbar-corner{display:none;width:0;height:0;background:transparent}
 * #app :is(.scroll,.hs,.pager,.car-tr,.seg,.qk,.tk-in){scrollbar-width:none}
 * #app :is(.scroll,.hs,.pager,.car-tr,.seg,.qk)::-webkit-scrollbar{display:none}
 * ```
 *
 * 语义拆解（对应规范 1.1）：
 * - **主内容区 `.scroll`** 与 **横向滚动容器 `.hs/.pager/.car-tr/.seg/.qk`** → **完全隐藏**滚动条。
 * - **其余容器**（原型中仅 `.hx` 横屏行情表、`.pk-l` 选股列表）→ **保留 4px 细滚动条**，
 *   滑块为强调色 45% 透明度、圆角 4、轨道透明。
 *
 * RN 的 `ScrollView.indicatorStyle` 只接受 `'default' | 'black' | 'white'`，
 * 无法自定义 4px 宽度与主题色，故此处**自绘**滑块：
 * - 轨道宽/高 4px，透明；
 * - 滑块宽/高 4px，圆角 4，颜色为强调色 45% 透明度；
 * - 通过 `onScroll` 实时计算滑块位置与尺寸。
 */
import React, { useMemo, useRef } from 'react';
import {
  StyleSheet,
  View,
  Pressable,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useTheme } from '../theme/ThemeContext';

/** 把 `#RRGGBB` 转成 `rgba(r,g,b,a)`；已是 rgba/rgb 则原样返回 */
export function withAlpha(color: string, alpha: number): string {
  const hex = color.trim();
  if (hex.startsWith('#')) {
    const h = hex.length === 4
      ? hex
          .slice(1)
          .split('')
          .map((c) => c + c)
          .join('')
      : hex.slice(1, 7);
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }
  if (hex.startsWith('rgb(')) {
    return hex.replace('rgb(', 'rgba(').replace(')', `,${alpha})`);
  }
  return hex;
}

/**
 * 终点三角形的边长（CSS px）—— 金标实测 4.5px 底边 / 6px 高。
 * 右端按钮按此宽度右对齐，使顶点与容器右边缘齐平（与左端对称）。
 */
const ARROW_SIZE = 4.5;

/**
 * 水平细滚动条（4px）—— 对应原型 `.hx` / `.pk-l` 等保留滚动条的容器。
 *
 * ⚠️ 原型的滚动条**滑块可拖动**（Chrome 原生滚动条支持拖拽滑块），
 *   且 `.icards` 等横向滚动区会显示滚动条「两端按钮」（`::-webkit-scrollbar-button`）。
 *   RN 无原生滚动条，故自绘：
 * - 轨道宽/高 4px，透明；
 * - 滑块宽/高 4px，圆角 4，颜色为强调色 45% 透明度；
 * - 通过 `onScroll` 实时计算滑块位置与尺寸；
 * - 滑块支持**拖动**（`onStartShouldSetResponder` / `onResponderMove`），
 *   拖动时回调 `onDragTo(scrollX)`，由外层驱动 ScrollView 滚动；
 * - 轨道两端绘制**终点箭头**（◀ / ▶），点击可翻页一屏。
 *
 * @param contentWidth 内容总宽（超过 viewportWidth 时才显示滑块）
 * @param viewportWidth 可视区域宽
 * @param scrollX 当前横向滚动偏移
 * @param inset 左右内缩（对应原型滚动条贴合容器边缘）
 */
export function ThinHScrollBar({
  contentWidth,
  viewportWidth,
  scrollX,
  inset = 0,
  style,
  onDragTo,
  onStep,
}: {
  contentWidth: number;
  viewportWidth: number;
  scrollX: number;
  inset?: number;
  /** 附加样式（如绝对定位贴底） */
  style?: StyleProp<ViewStyle>;
  /** 拖动滑块时的目标偏移回调 */
  onDragTo?: (x: number) => void;
  /** 点击两端箭头时的翻页回调（delta = ±viewportWidth） */
  onStep?: (delta: number) => void;
}) {
  const { colors } = useTheme();

  const thumbColor = useMemo(() => withAlpha(colors.ac, 0.45), [colors.ac]);

  /** 滑块宽度：按内容/视口比例，最小 24px */
  const thumbW = useMemo(() => {
    if (viewportWidth <= 0 || contentWidth <= viewportWidth) return 0;
    return Math.max(24, (viewportWidth / contentWidth) * viewportWidth);
  }, [contentWidth, viewportWidth]);

  /** 滑块可移动的最大距离 */
  const maxTravel = Math.max(0, viewportWidth - thumbW - inset * 2);

  const left = useMemo(() => {
    if (contentWidth <= 0 || viewportWidth <= 0) return inset;
    const ratio = Math.min(1, Math.max(0, scrollX / (contentWidth - viewportWidth)));
    return inset + ratio * maxTravel;
  }, [contentWidth, inset, maxTravel, scrollX, viewportWidth]);

  /** 拖动起点（滑块左边缘 + 按下时的屏幕横坐标） */
  const dragStart = useRef<{ thumbLeft: number; pageX: number } | null>(null);

  const maxScroll = Math.max(0, contentWidth - viewportWidth);

  if (thumbW <= 0) return null;

  return (
    <View style={[st.track, { width: viewportWidth }, style]}>
      {/**
       * 左端「终点图标」—— 对应 Chrome 原生横向滚动条的左端按钮。
       *
       * 金标实测（`组件/市场/05_A股·A股.html`，`.icards` 横向溢出时）：
       *   · 形状为**单个** ◀ 三角形（顶点朝左、贴住容器左边缘），
       *     底边高 6px、高 4.5px（CSS px），垂直居中于滚动条。
       *   · 颜色与滑块一致：`color-mix(in srgb, var(--ac) 45%, transparent)`。
       *
       * ⚠️ 旧实现把 `borderLeftWidth` 与 `borderRightWidth` 同时设为 5，
       *   且只覆盖了其中一侧的颜色 —— RN 中未被覆盖的一侧会取默认**黑色**，
       *   于是渲染出「黑 ▶ + 强调色 ◀」两个方向相反的三角形（用户反馈的
       *   「做了 2 个向内的三角形」）。这里改为**每端只保留一侧边框**，
       *   且顶点朝向容器外侧（贴住卡片边框）。
       */}
      <Pressable
        onPress={() => onStep?.(-viewportWidth)}
        hitSlop={8}
        style={[st.endBtn, { left: 0 }]}
        pointerEvents="auto"
      >
        <View
          style={[
            st.endArrowLeft,
            { borderRightColor: thumbColor },
          ]}
        />
      </Pressable>

      {/**
       * 滑块（可拖动）
       *
       * ⚠️ 用户反馈「市场这个横向的滚动条，我经常拉不动」——
       *   旧实现用 `e.nativeEvent.locationX`（相对**当前目标元素**的坐标）。
       *   手指按下在滑块左缘时 locationX≈0，一旦滑块移动，
       *   locationX 变成「相对新位置」的坐标 ⇒ 增量被放大/归零 ⇒ 拖不动。
       * ⇒ 改用**屏幕绝对坐标 `pageX`** 计算位移，并加**拖拽命中放大**
       *   （滑块上下各扩 8px 便于手指按到）。
       */}
      <View
        style={[st.thumb, { width: thumbW, left, backgroundColor: thumbColor }]}
        pointerEvents="auto"
        hitSlop={{ top: 10, bottom: 10, left: 4, right: 4 }}
        onStartShouldSetResponder={() => !!onDragTo}
        onMoveShouldSetResponder={() => !!onDragTo}
        onResponderGrant={(e) => {
          dragStart.current = {
            thumbLeft: left,
            pageX: e.nativeEvent.pageX,
          };
        }}
        onResponderMove={(e) => {
          const st0 = dragStart.current;
          if (!st0 || !onDragTo) return;
          const dx = e.nativeEvent.pageX - st0.pageX;
          const nextLeft = Math.min(
            viewportWidth - thumbW - inset,
            Math.max(inset, st0.thumbLeft + dx),
          );
          const ratio =
            maxTravel > 0 ? (nextLeft - inset) / maxTravel : 0;
          onDragTo(Math.max(0, Math.min(maxScroll, ratio * maxScroll)));
        }}
        onResponderRelease={() => {
          dragStart.current = null;
        }}
        onResponderTerminate={() => {
          dragStart.current = null;
        }}
      />

      {/* 右端「终点图标」—— 顶点朝右，贴住容器右边缘 */}
      <Pressable
        onPress={() => onStep?.(viewportWidth)}
        hitSlop={8}
        style={[st.endBtn, { left: viewportWidth - ARROW_SIZE }]}
        pointerEvents="auto"
      >
        <View
          style={[
            st.endArrowRight,
            { borderLeftColor: thumbColor },
          ]}
        />
      </Pressable>
    </View>
  );
}

/**
 * 垂直细滚动条（4px）—— 对应原型 `.pk-l` 等保留滚动条的容器。
 */
export function ThinVScrollBar({
  contentHeight,
  viewportHeight,
  scrollY,
  inset = 0,
}: {
  contentHeight: number;
  viewportHeight: number;
  scrollY: number;
  inset?: number;
}) {
  const { colors } = useTheme();
  const thumbColor = useMemo(() => withAlpha(colors.ac, 0.45), [colors.ac]);

  const thumbH = useMemo(() => {
    if (viewportHeight <= 0 || contentHeight <= viewportHeight) return 0;
    return Math.max(24, (viewportHeight / contentHeight) * viewportHeight);
  }, [contentHeight, viewportHeight]);

  const maxTravel = Math.max(0, viewportHeight - thumbH - inset * 2);

  const top = useMemo(() => {
    if (contentHeight <= 0 || viewportHeight <= 0) return inset;
    const ratio = Math.min(1, Math.max(0, scrollY / (contentHeight - viewportHeight)));
    return inset + ratio * maxTravel;
  }, [contentHeight, inset, maxTravel, scrollY, viewportHeight]);

  if (thumbH <= 0) return null;

  return (
    <View style={[st.vTrack, { height: viewportHeight }]} pointerEvents="none">
      <View style={[st.vThumb, { height: thumbH, top, backgroundColor: thumbColor }]} />
    </View>
  );
}

const st = StyleSheet.create({
  /** 原型 `::-webkit-scrollbar{ height:4px; background:transparent }` */
  track: {
    height: 4,
    backgroundColor: 'transparent',
    position: 'relative',
  },
  /** 原型 `::-webkit-scrollbar-thumb{ border-radius:4px }` */
  thumb: {
    position: 'absolute',
    top: 0,
    height: 4,
    borderRadius: 4,
  },
  /**
   * 滚动条两端的「终点图标」—— 对应 Chrome 原生横向滚动条的左/右端按钮。
   *
   * 金标实测（`组件/市场/05_A股·A股.html`，`.icards` 横向溢出时，6× 放大）：
   *   · 单个三角形，顶点朝**外**（左端 ◀ 顶点朝左、右端 ▶ 顶点朝右）；
   *   · 底边宽 **4.5px**、高 **6px**（即 borderRight/borderLeft = 4.5，
   *     borderTop/borderBottom = 3）；
   *   · 顶点距容器边缘约 2.7px，底边紧贴滑块方向；
   *   · 颜色与滑块一致 = `color-mix(in srgb, var(--ac) 45%, transparent)`。
   */
  endBtn: {
    position: 'absolute',
    top: -1,
    width: ARROW_SIZE,
    height: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /**
   * 左端 ◀（顶点朝左，贴住卡片边框）。
   *
   * ⚠️ 只保留 `borderRight` 一侧 —— CSS border trick 中，若某侧宽度 > 0
   *   而未指定颜色，浏览器/RN 会回落到**默认黑色**，从而多渲染出
   *   一个方向相反的三角形（用户反馈的「做了 2 个向内的三角形」）。
   */
  endArrowLeft: {
    width: 0,
    height: 0,
    borderTopWidth: 3,
    borderBottomWidth: 3,
    borderRightWidth: 4.5,
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
    borderLeftWidth: 0,
  },
  /** 右端 ▶（顶点朝右，贴住卡片边框） */
  endArrowRight: {
    width: 0,
    height: 0,
    borderTopWidth: 3,
    borderBottomWidth: 3,
    borderLeftWidth: 4.5,
    borderRightWidth: 0,
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
  },
  vTrack: {
    width: 4,
    backgroundColor: 'transparent',
    position: 'relative',
  },
  vThumb: {
    position: 'absolute',
    left: 0,
    width: 4,
    borderRadius: 4,
  },
});
