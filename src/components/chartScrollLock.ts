/**
 * 图表手势锁 —— 让 K 线在 **React Native Web** 上能拖动 / 缩放。
 *
 * ## 问题（用户反馈 2026-11-28）
 *
 * > 「K线为何就没办法左右移动了？放大放小了？」
 *
 * ## 根因
 *
 * `react-native-web@0.21` 的 `ScrollView` 渲染成 `<div style="overflow-y:auto">`，
 * 浏览器**原生滚动**先于 React 的合成事件发生 ⇒ 横向拖动被父容器
 * `overflow-x` / `overflow-y` 的滚动行为吃掉，`PanResponder` 收不到 move 事件。
 *
 * ⚠️ **光靠 `touchAction: 'none'` 不够** —— RNW 的 `ScrollView` 是
 * `<div>` + `overflow: auto`，浏览器仍会先滚动。
 *
 * ## 方案（三管齐下）
 *
 * 1. **`touchAction: 'none'`** —— 让浏览器**不把触摸转成滚动**。
 * 2. **父级 `ScrollView` 的 `scrollEnabled={false}`** —— 图表被按住时
 *    临时禁掉父级滚动（图表区域不再能上下滚，但这是同花顺/东财的行为）。
 * 3. **CSS `overscroll-behavior: contain` + `overflow: hidden`** ——
 *    图表容器自身不滚动，也不把滚动「冒泡」给祖先。
 *
 * ## 用法
 *
 * ```tsx
 * // 父级
 * const locked = useChartScrollLock();
 * <ScrollView scrollEnabled={!locked}>…</ScrollView>
 *
 * // 图表内部
 * useChartScrollLockAcquirer(); // 在 PanResponder grant 时 set(true)
 * ```
 */
import type { ViewStyle } from 'react-native';

/** 当前是否有图表正在按住（全局单例） */
let locked = false;
let lockCount = 0;

/** 订阅者 */
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((l) => l());
}

/**
 * 读取当前锁定状态。
 *
 * ⚠️ **不是 React state** —— 图表在 `PanResponder` 回调里（render 之外）
 *    改它 ⇒ 用「订阅 + useSyncExternalStore」通知父组件。
 */
export function isChartScrollLocked(): boolean {
  return locked;
}

/** 订阅锁定状态变化 */
export function subscribeChartScrollLock(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/** 加锁（图表开始手势） */
export function lockChartScroll(): void {
  lockCount += 1;
  if (lockCount === 1) {
    locked = true;
    emit();
  }
}

/** 解锁（图表结束手势） */
export function unlockChartScroll(): void {
  if (lockCount === 0) return;
  lockCount -= 1;
  if (lockCount === 0) {
    locked = false;
    emit();
  }
}

/** 强制解锁（组件卸载 / 路由切换时用） */
export function resetChartScrollLock(): void {
  if (lockCount === 0) return;
  lockCount = 0;
  locked = false;
  emit();
}

/**
 * 图表容器应加的样式（RNW 专用）。
 *
 * ⚠️ **`touchAction: 'none'`** 是关键 —— 它告诉浏览器
 *    「这个元素上的触摸**不要**触发滚动 / 缩放」。
 *
 * ⚠️ **类型** —— React Native 的 `ViewStyle` **没有** `touchAction` 字段
 *    （原生端不支持）⇒ 这里用 `as unknown as ViewStyle` 强制转换。
 *    原生端 RN 会忽略未知样式属性（不报错）⇒ 两端安全。
 */
export const CHART_TOUCH_STYLE = {
  touchAction: 'none',
  overscrollBehavior: 'contain',
} as unknown as ViewStyle;
