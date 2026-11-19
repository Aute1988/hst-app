/**
 * ⚠️ **页面级资金门禁** —— 2026-11-15
 *
 * ## 为什么需要
 *
 * 用户反馈：「登录账号还没开户，居然就可以充值了」。
 *
 * 之前只在**入口按钮**上挂了 `useAccountGuard('account')`
 * （资产页快捷按钮 / 交易大厅），但**页面本身**没有兜底 ⇒
 * 任何绕过入口的路径（深链、`navigation.navigate('Deposit')`、
 * 其它页面直接 push）都能进到充值页。
 *
 * ## 做法
 *
 * 在资金类页面（充值 / 提现 / 转换）里用本 hook：
 * - 已登录且已开户 ⇒ `allowed = true`，页面正常渲染；
 * - 未登录 ⇒ 拉起登录弹层并返回；
 * - 已登录未开户 ⇒ 提示「请先完成开户」并返回。
 *
 * ## ⚠️ 判定时机（**最容易踩的坑**）
 *
 * 登录态和开户态都是**异步恢复**的：
 *   - `useSessionBootstrap` 从 AsyncStorage 读 token → `api.setAccessToken()`；
 *   - 随后才 `syncAccountStatus()` 拉 `GET /account/status` 写 `account.opened`。
 *
 * ⇒ 如果刚启动 App 就点进充值页，本地 `account.opened` 可能还是
 *   **上一次退出登录时残留的 `false`**（`store.logout()` 会把它重置）
 *   ⇒ 直接读 store 会**误判成「未开户」**，把已开户用户挡在门外。
 *
 * ⇒ 本 hook 的判定顺序：
 *   ① `waitForToken()` —— 等 token 就绪（最多 3s；持久化里没 token ⇒ 立刻判定）；
 *   ② 未登录 ⇒ 拦截（拉起登录弹层）；
 *   ③ 本地显示「未开户」⇒ **再以后端为准**同步一次
 *      （`syncAccountStatus()` 拉 `GET /account/status`）；
 *   ④ 仍「未开户」⇒ 拦截（提示「请先完成开户」）。
 */
import { useEffect, useRef, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAppStore } from '../store/useAppStore';
import { useToast } from '../components/toast';
import { waitForToken } from '../api/tokenReady';
import { syncAccountStatus } from './useSession';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/** 判定结果 */
type Verdict = 'pending' | 'allow' | 'deny';

/**
 * @returns 是否允许展示页面内容
 */
export function useRequireAccount(): boolean {
  const navigation = useNavigation<Nav>();
  const { showToast } = useToast();
  const logged = useAppStore((s) => s.user.logged);
  const opened = useAppStore((s) => s.account.opened);
  const setTab = useAppStore((s) => s.setTab);

  const [verdict, setVerdict] = useState<Verdict>('pending');

  /** ⚠️ 只提示 / 跳转一次，避免 effect 重跑时反复弹 */
  const promptedLogin = useRef(false);
  const promptedOpen = useRef(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      /**
       * ① 等 token 就绪 —— 最多 3s。
       *    - AsyncStorage 里也没有 token ⇒ 用户本来就没登录 ⇒ 立刻判定；
       *    - 有 token ⇒ 等 `setAccessToken` 生效后再读 store。
       */
      await waitForToken();
      if (!alive) return;

      let st = useAppStore.getState();
      if (!st.user.logged) {
        setVerdict('deny');
        if (!promptedLogin.current) {
          promptedLogin.current = true;
          navigation.navigate('Auth');
          showToast('请先登录');
        }
        return;
      }

      /**
       * ② 本地显示「未开户」⇒ **以后端为准**再确认一次。
       *
       * ⚠️ 必须做这一步 —— 否则「刚启动 App / 刚登录完就点进来」会被误拦。
       */
      if (!st.account.opened) {
        try {
          await syncAccountStatus();
        } catch {
          /* 拉不到就按本地状态走 */
        }
        if (!alive) return;
        st = useAppStore.getState();
      }

      if (!st.account.opened) {
        setVerdict('deny');
        if (!promptedOpen.current) {
          promptedOpen.current = true;
          showToast('请先完成开户');
          /* 与 `useAccountGuard('account')` 保持一致：提示后回退并切到「开户」Tab */
          setTimeout(() => {
            if (!alive) return;
            navigation.popToTop();
            setTab('open');
          }, 700);
        }
        return;
      }

      setVerdict('allow');
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logged, opened]);

  /**
   * ⚠️ **乐观渲染** —— 判定还在进行中（`pending`）且 store 已经显示
   *   「已登录 + 已开户」⇒ 直接放行，避免正常用户看到空壳一闪。
   *
   * 一旦异步判定完成（`allow` / `deny`）⇒ 以判定结果为准。
   */
  return verdict === 'allow' || (verdict === 'pending' && logged && opened);
}
