/**
 * 受限功能拦截 —— 对应原型 `index.html` 的 `needLogin()` / `needAcct()`
 *
 * 原型（L1683-1684）：
 * ```js
 * function needLogin(){ if(S.logged) return true; openLogin(); toast('请先登录'); return false }
 * function needAcct(){
 *   if(!needLogin()) return false;
 *   if(S.opened) return true;
 *   toast('请先完成开户');
 *   setTimeout(()=>{ stack.slice().forEach(()=>pop()); switchTab('open') }, 700);
 *   return false;
 * }
 * ```
 *
 * 即：
 * - 未登录 → 拉起登录弹层 + 提示「请先登录」；
 * - 已登录但未开户 → 提示「请先完成开户」，700ms 后**回退整个页面栈**并切到「开户」Tab。
 *
 * ⚠️ RN 侧没有全局 `pop()`，回退栈用 `navigation.popToTop()` 等价实现；
 *   切 Tab 走 store（`useAppStore.setTab('open')`，见 `RootNavigator`）。
 */
import { useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAppStore } from '../store/useAppStore';
import { useToast } from '../components/toast';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/** 拦截级别 */
export type GuardLevel =
  /** 仅需登录（原型 `needLogin`）—— 资产 / 订单 / 交易大厅 */
  | 'login'
  /** 需已开户（原型 `needAcct`）—— 资金存取 / 资金转换 / 账户中心 / 新股申购 */
  | 'account';

/**
 * 返回一个「受限功能守卫」函数。
 *
 * @param level 拦截级别，默认 `'account'`
 * @returns 守卫函数：`(action) => boolean`
 *          返回 `true` 表示**允许**执行；`false` 表示已被拦截，调用方应立即 return。
 */
export function useAccountGuard(level: GuardLevel = 'account') {
  const navigation = useNavigation<Nav>();
  const { showToast } = useToast();
  const logged = useAppStore((s) => s.user.logged);
  const opened = useAppStore((s) => s.account.opened);
  const setTab = useAppStore((s) => s.setTab);

  return useCallback(
    (action: () => void) => {
      // 未登录 → 拉起登录弹层并提示
      if (!logged) {
        navigation.navigate('Auth');
        showToast('请先登录');
        return false;
      }
      // 已登录但未开户 → 提示 + 700ms 后回退栈并切到「开户」Tab
      if (level === 'account' && !opened) {
        showToast('请先完成开户');
        setTimeout(() => {
          navigation.popToTop();
          setTab('open');
        }, 700);
        return false;
      }
      action();
      return true;
    },
    [level, logged, navigation, opened, setTab, showToast],
  );
}
