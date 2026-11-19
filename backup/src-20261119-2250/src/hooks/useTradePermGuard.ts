/**
 * 交易权限守卫 —— 港股 / 美股未开通权限时拦截买入 / 卖出
 *
 * ⚠️ 用户需求：**客户权益不满足（未开通港股 / 美股交易权限）时，
 *    港股和美股的买入、卖出都要提示「权益不足」。**
 *
 * 对应原型 `20261106.html` L1934 `tsSubmit()`：
 * ```js
 * if(!permOk(Q[TS.k].mkt)){
 *   const n=PERM_CFG[Q[TS.k].mkt].name;
 *   closeSheet();
 *   toast('请先申请开通'+n+'交易权限');
 *   return setTimeout(()=>openFeat('交易权限'),400);
 * }
 * ```
 *
 * ⚠️ RN 侧在**点击「买入 / 卖出」时**就拦截（早于打开下单弹层），
 *    提示文案为「XX交易权益不足，请先申请开通」。
 *
 * ⚠️ 用户需求（本轮）：**三个市场统一判定** —— 开户只开一个市场，
 *    该市场开户即默认 `'on'`；其余市场必须另行申请成功。
 */
import { useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAppStore } from '../store/useAppStore';
import { useToast } from '../components/toast';
import { permOk, permDeniedText } from '../utils/tradePerm';
import type { MarketKey } from '../types/market';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/**
 * 返回「交易权限守卫」函数。
 *
 * @returns 守卫函数 `(mkt: MarketKey, action: () => void) => boolean`
 *          返回 `true` 表示**允许**执行；`false` 表示已被拦截（已弹提示）。
 */
export function useTradePermGuard() {
  const navigation = useNavigation<Nav>();
  const { showToast } = useToast();
  const tradePerms = useAppStore((s) => s.account.tradePerms);

  return useCallback(
    (mkt: MarketKey, action: () => void) => {
      if (permOk(mkt, tradePerms)) {
        action();
        return true;
      }
      /**
       * 权益不足 —— 提示 + 引导到「交易权限」页申请开通
       * （对应原型 `setTimeout(()=>openFeat('交易权限'),400)`）。
       */
      showToast(permDeniedText(mkt));
      setTimeout(() => {
        navigation.navigate('TradePermission');
      }, 400);
      return false;
    },
    [tradePerms, navigation, showToast],
  );
}
