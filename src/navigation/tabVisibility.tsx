/**
 * Tab 可见性上下文
 *
 * ⚠️ **2026-11-19** —— 一级 Tab 页改为**常驻挂载**（不卸载）。
 *
 * ## 为什么
 *
 * 原来 `RootNavigator.tsx` 用条件渲染：
 * ```tsx
 * {tab === 'market' && <MarketScreen />}
 * ```
 * ⇒ 切走 Tab 时 `MarketScreen` 被**卸载** ⇒ 切回来时**重新挂载**
 * ⇒ 所有 `useState` 归零、所有 `useEffect` 重跑 ⇒ **每次都重新加载一遍**
 * （用户反馈：「为什么每次切回到市场页面就要重新加载呢」）。
 *
 * ## 现在的做法
 *
 * 页面**常驻挂载**，不可见时用 `display: 'none'` 隐藏（RN 原生支持，
 * 零布局开销、零重渲染副作用）。
 *
 * ⚠️ **但「常驻」不等于「一直干活」** ——
 *    页面里的定时器 / 轮询在不可见时应该**暂停**，
 *    否则 5 个页面同时在跑轮询 ⇒ 后端压力 ×5。
 *
 * ⇒ 用本 Context 告诉页面「你现在可见吗」，
 *    页面自己决定要不要跑定时器（见 `useTabVisible`）。
 */
import React, { createContext, useContext, useMemo, type ReactNode } from 'react';

const TabVisibleContext = createContext<boolean>(true);

/**
 * 提供「当前 Tab 是否可见」。
 *
 * ⚠️ **默认 `true`** —— 二级页（`Stack.Screen`）不在 Tab 容器里，
 *    默认可见 ⇒ 不需要额外处理。
 */
export function TabVisibleProvider({
  visible,
  children,
}: {
  visible: boolean;
  children: ReactNode;
}) {
  const value = useMemo(() => visible, [visible]);
  return <TabVisibleContext.Provider value={value}>{children}</TabVisibleContext.Provider>;
}

/**
 * 当前所在的一级 Tab 是否可见。
 *
 * 用法：
 * ```tsx
 * const visible = useTabVisible();
 * useEffect(() => {
 *   if (!visible) return undefined;   // 不可见 ⇒ 不跑轮询
 *   const id = setInterval(pull, 8000);
 *   return () => clearInterval(id);
 * }, [visible]);
 * ```
 */
export function useTabVisible(): boolean {
  return useContext(TabVisibleContext);
}
