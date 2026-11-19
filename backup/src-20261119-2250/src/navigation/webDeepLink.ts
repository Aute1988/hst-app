/**
 * Web 端深链 —— 供**代码级审计工具**驱动 RN 应用直达任意页面。
 *
 * 仅 Web 生效（`Platform.OS === 'web'`），生产构建无副作用：
 * - `?route=Ipo`              → 导航到对应路由
 * - `?route=Detail&code=00700`
 * - `?tab=market`             → 切换底部主 Tab
 *
 * ⚠️ 本文件仅用于审计，不属于业务逻辑。
 */
import { useEffect } from 'react';
import { Platform } from 'react-native';
import type { NavigationContainerRef } from '@react-navigation/native';
import type { RootStackParamList } from './routes';

/** 待处理的深链请求（NavigationContainer onReady 之前挂起） */
let pending: { route: string; params: Record<string, unknown> } | null = null;

/** 读取当前 URL 的深链参数 */
export function readDeepLink(): { route: string; params: Record<string, unknown> } | null {
  if (Platform.OS !== 'web') return null;
  if (typeof window === 'undefined') return null;
  const q = new URLSearchParams(window.location.search);
  const route = q.get('route');
  if (!route) return null;
  const params: Record<string, unknown> = {};
  for (const k of [
    'code',
    'name',
    'scope',
    'tab',
    'title',
    'market',
    'side',
    'mode',
    'step',
    /** ⚠️ 用户需求 1 / 2：充值订单 / 提现订单的 `kind` */
    'kind',
  ]) {
    const v = q.get(k);
    if (v !== null) params[k] = v;
  }
  return { route, params };
}

/**
 * 在 `NavigationContainer` ready 后执行挂起的深链导航。
 * 由 `RootNavigator` 的 `onReady` 调用。
 */
export function flushDeepLink(
  navRef: React.RefObject<NavigationContainerRef<RootStackParamList> | null>,
): void {
  if (Platform.OS !== 'web') return;
  if (!pending) {
    pending = readDeepLink();
  }
  if (!pending || !navRef.current) return;
  const { route, params } = pending;
  pending = null;
  const nav = navRef.current as unknown as {
    navigate: (name: string, params?: Record<string, unknown>) => void;
  };
  nav.navigate(route, params);
}

/** 监听浏览器前进/后退，重新应用深链 */
export function useWebDeepLink(): void {
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const apply = () => {
      const d = readDeepLink();
      if (d) pending = d;
      window.dispatchEvent(new CustomEvent('hst:deeplink'));
    };
    window.addEventListener('popstate', apply);
    return () => window.removeEventListener('popstate', apply);
  }, []);
}
