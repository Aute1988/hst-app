/**
 * ⭐⭐ **2026-11-24** —— **站点配置 hook**（`GET /index/config`）。
 *
 * ## 为什么需要
 *
 * 客服链接之前写死在 `src/utils/customerService.ts`
 * ⇒ 换客服域名必须**重新打包 App**。
 *
 * ⇒ 现在改成**从后台取**（`data.kfserver`）⇒ 后台改一下，App 自动生效。
 *
 * ## ⭐⭐ **不兜底**（2026-11-24 用户明确要求）
 *
 * 后台没给地址 / 给的不是合法 URL / 接口挂了 ⇒ 返回 `null`
 * ⇒ 由页面**显示错误提示**，**不**偷偷用写死的旧地址顶上去。
 *
 * ## 用法
 *
 * ```tsx
 * const kfUrl = useCustomerServiceUrl();   // 客服链接；不可用时为 null
 * ```
 *
 * ⚠️ **重渲染保证** —— 用 `useSyncExternalStore` 订阅配置版本号
 *   ⇒ 后台配置拉回来后，页面**自动**重渲染（不用手动刷新）。
 */

import { useEffect, useSyncExternalStore } from 'react';
import {
  fetchIndexConfig,
  getIndexConfig,
  getVersion,
  subscribe,
} from '../api/appConfig';

/**
 * ⭐⭐ **取客服链接**（后台 `kfserver`）。
 *
 * @returns 合法 `http(s)://` 地址；**不可用时为 `null`**（不兜底）。
 */
export function useCustomerServiceUrl(): string | null {
  /** 订阅配置版本号 ⇒ 后台配置到位后自动重渲染 */
  useSyncExternalStore(subscribe, getVersion, getVersion);
  const cfg = getIndexConfig();
  const raw = (cfg?.kfserver ?? '').trim();
  if (!raw || !/^https?:\/\//i.test(raw)) return null;
  return raw;
}

/**
 * 取完整站点配置（`GET /index/config` 的 `data`）。
 *
 * ⚠️ `null` = 尚未拉取 / 拉取失败。
 */
export function useIndexConfig() {
  useSyncExternalStore(subscribe, getVersion, getVersion);
  return getIndexConfig();
}

/**
 * 拉取站点配置（幂等 —— 已拉过就不重复请求，除非 `force`）。
 *
 * ⚠️ **失败静默降级**（不抛错、不打断页面）。
 *
 * ⚠️ 用 `useEffect` 而不是直接在渲染期调 —— 避免在 render 阶段发请求
 *   （React 严格模式会重复渲染 ⇒ 重复请求）。
 */
export function useFetchIndexConfig(force = false): void {
  useSyncExternalStore(subscribe, getVersion, getVersion);
  useEffect(() => {
    void fetchIndexConfig(force);
  }, [force]);
}
