/**
 * token 就绪等待 —— **纯后端接入的公共前置**。
 *
 * ## 为什么需要
 *
 * `useSessionBootstrap` 是**异步**恢复 token 的：
 * ```
 * AsyncStorage.getItem('hst.token')   ← 异步（Web 端 = localStorage）
 *   → api.setAccessToken(token)       ← 这时内存里才有 token
 * ```
 * 而各页面/各 hook 的请求在 App 启动时**同时**发出 ⇒
 * **首次请求常常不带 token** ⇒ 后端返 `40100`。
 *
 * ⚠️ 后果分两种：
 *   1. 请求失败 ⇒ 页面显示空（如「暂无可用充值地址」「暂无自选股」）；
 *   2. 更糟 —— client 里「带了 token 却 401 ⇒ 判定登录失效」的逻辑，
 *      在**内存 token 已恢复、但某个请求用的是更早的空 token** 时，
 *      会触发 `onUnauthorized` ⇒ **清空 token + 清空自选**。
 *
 * ## 做法
 *
 * 轮询内存里的 token；**同时**查一次 AsyncStorage：
 * - AsyncStorage 里也没有 ⇒ 用户本来就没登录 ⇒ **立刻放弃**（不拖慢首屏）；
 * - 有 ⇒ 等 `setAccessToken` 生效（最多 `timeoutMs`）。
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getAccessToken } from './client';

/** token 存储 key（与 `api/config.ts` / `hooks/useSession.ts` 一致） */
const TOKEN_KEY = 'hst.token';

export async function waitForToken(timeoutMs = 3000): Promise<string | null> {
  const start = Date.now();
  for (;;) {
    const t = getAccessToken();
    if (t) return t;

    /**
     * ⚠️ **持久化里也没有 token** ⇒ 用户本来就没登录
     *   ⇒ 不用再等（否则首屏白等 3s）。
     */
    let stored: string | null = null;
    try {
      stored = await AsyncStorage.getItem(TOKEN_KEY);
    } catch {
      /* 读不到就按「有」处理，最多等 timeoutMs */
    }
    if (!stored) return null;

    if (Date.now() - start > timeoutMs) return null;
    await new Promise((r) => setTimeout(r, 100));
  }
}
