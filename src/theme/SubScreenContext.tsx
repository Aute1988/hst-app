/**
 * 二级页上下文 —— 对应原型 `.sub`
 *
 * 原型 `样式/components.css`：
 *   L366 `.sub .blk{ margin:8px 0 0; border-radius:0; box-shadow:none }`
 *   L473 `.sub .blk:after{ display:none }`
 *
 * 含义：**二级页容器 `.sub` 内的 `.blk` 不显示 HUD 四角刻线**，
 * 且圆角/阴影被覆盖。一级页（`.blk` 直接挂在 `.page > .scroll` 下）则显示。
 *
 * 原型中二级页通过 `push()` 动态插入 `<div class="sub">` 实现，
 * RN 中对应的是 `native-stack` 的非 `Tabs` 路由。
 * 这里用 Context 统一标记，避免逐页传参导致遗漏。
 */
import React, { createContext, useContext, useMemo } from 'react';

/** 当前是否处于二级页（`.sub`）内 */
const SubScreenContext = createContext(false);

/**
 * 二级页容器 —— 包裹二级页内容，自动关闭 `.blk` 的 HUD 角标。
 *
 * 用法（`RootNavigator` 中已统一包裹所有非 `Tabs` 路由）：
 * ```tsx
 * <SubScreenProvider><MyScreen /></SubScreenProvider>
 * ```
 */
export function SubScreenProvider({ children }: { children: React.ReactNode }) {
  const value = useMemo(() => true, []);
  return <SubScreenContext.Provider value={value}>{children}</SubScreenContext.Provider>;
}

/**
 * 是否处于二级页内。
 * @returns `true` 表示在 `.sub` 容器内（`.blk` 不显示 HUD 角标）
 */
export function useIsSubScreen(): boolean {
  return useContext(SubScreenContext);
}
