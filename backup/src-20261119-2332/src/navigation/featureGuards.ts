/**
 * 功能门禁清单 —— 严格对齐原型 `20261102.html` 的 `needLogin()` / `needAcct()`。
 *
 * 原型定义（`index.html` L1990-1991）：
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
 * 各功能的判定（原型源码行号）：
 *   needLogin()：
 *     L2028 `F.订单`
 *     L2074 `plDo`（战略配售申购/取消）
 *     L2171 `F.资产`
 *     L2241 `actJoin`（活动报名）
 *   needAcct()：
 *     L1817 `trade`（买入/卖出）
 *     L2018 `tsSubmit`（提交交易）
 *     L2063 `ipoSub`（新股申购）
 *     L2039 `mtTrade`（融资融券还款）
 *     L2177 `F.转入资金`
 *     L2191 `F.转出资金`
 *     L2209 `F.资金转换`
 *     L2214 `F.货币兑换`
 *     L2297 `tdhTrade`（交易大厅下单）
 *     L2338 `thSubmit`
 *     L2357 `F.资产账户`（账户中心）
 *     L2394 `F.资金明细`
 *     L2416 `F.手续费明细`（费用明细）
 */

/**
 * 需**已开户**（`needAcct`）的功能名。
 *
 * ⚠️ `交易大厅` 本身**不拦**（原型 `F.交易大厅 = m => {…}` 无门禁），
 *    只有其中的**下单动作** `tdhTrade` 才拦。
 */
export const ACCOUNT_REQUIRED_FEATURES = new Set([
  // 资金
  '资金存入',
  '转入资金',
  '资金提取',
  '转出资金',
  '资金转换',
  '货币兑换',
  '资金明细',
  '费用明细',
  '手续费明细',
  // 账户
  '账户中心',
  '资产账户',
]);

/**
 * 仅需**登录**（`needLogin`）的功能名。
 */
export const LOGIN_REQUIRED_FEATURES = new Set([
  '我的资金',
  '我的资产',
  '资产',
  '我的订单',
  '订单',
]);

/**
 * 某个功能名对应的门禁级别。
 * @returns `'account'` | `'login'` | `null`（不拦）
 */
export function guardLevelOf(name: string): 'account' | 'login' | null {
  if (ACCOUNT_REQUIRED_FEATURES.has(name)) return 'account';
  if (LOGIN_REQUIRED_FEATURES.has(name)) return 'login';
  return null;
}
