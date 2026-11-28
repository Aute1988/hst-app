/**
 * Hook —— 父级 `ScrollView` 感知「图表正在手势中」。
 *
 * ## 为什么需要（用户反馈 2026-11-28）
 *
 * > 「K线为何就没办法左右移动了？放大放小了？」
 *
 * `react-native-web` 的 `ScrollView` 渲染成 `<div style="overflow-y:auto">`，
 * 浏览器**原生滚动**先于 React 合成事件发生 ⇒ K 线的横向拖动被吃掉。
 *
 * ⇒ 按住图表时把父级 `ScrollView` 的 `scrollEnabled` 关掉，
 *   浏览器就不再滚动 ⇒ 手势事件全部归 `PanResponder`。
 *
 * ## 用法
 *
 * ```tsx
 * const chartLocked = useChartScrollLock();
 * <ScrollView scrollEnabled={!chartLocked}>…</ScrollView>
 * ```
 */
import { useCallback, useSyncExternalStore } from 'react';
import {
  isChartScrollLocked,
  subscribeChartScrollLock,
} from '../components/chartScrollLock';

/**
 * 返回当前是否应禁用父级滚动。
 *
 * ⚠️ 用 `useSyncExternalStore` —— 锁状态在 `PanResponder` 回调里改
 *    （render 之外）⇒ 必须是**外部 store** 才能触发重渲染。
 */
export function useChartScrollLock(): boolean {
  const subscribe = useCallback(
    (cb: () => void) => subscribeChartScrollLock(cb),
    [],
  );
  const getSnapshot = useCallback(() => isChartScrollLocked(), []);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
