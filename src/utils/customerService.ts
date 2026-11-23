/**
 * 在线客服 —— **在 App 内打开**客服官网
 *
 * ⚠️ **2026-11-19 用户需求**（演进）——
 *   1. 初版：所有「在线客服」入口用 `Linking.openURL` 跳**系统浏览器**。
 *   2. 二版：改为在 **App 内部**打开（内嵌 WebView），**不跳浏览器**。
 *   3. 三版：内嵌页里的「浏览器打开」按钮也**全部删除** ⇒
 *      页面里不再有任何引导跳出 App 的出口。
 *
    10| * ⚠️⭐⭐ **2026-11-24 用户需求** —— 客服链接**不再写死**，改成**从后台取**。
 *
 * ## 数据来源
 *
 * 后端 `GET /index/config` 的 `data.kfserver` 字段 = 客服链接地址。
 *
 * 实测（2026-11-24）：
 * ```
 * GET https://api.oqmpgz.cn/index/config
 * → data.kfserver = "aaabbbccc"     ← ⚠️ 后端当前是**测试值**
 * ```
 *
 * ## ⭐⭐ **不兜底**（2026-11-24 用户明确要求）
 *
 * **前端不再保留任何写死的客服链接** ⇒
 * - 后台给了地址 ⇒ 就用它；
 * - 后台没给 / 给的不是合法 URL / 接口挂了 ⇒ **显示错误提示**，
 *   **不**偷偷用一个写死的旧地址顶上去。
 *
 * ⇒ 好处：后台改地址 ⇒ App 自动生效；后台配错 ⇒ 用户**看得见**，
 *   而不是被一个「看起来能用但其实是旧地址」的页面掩盖。
 *
 * ## 实现
 * 走 `CustomerServiceWebScreen`（内嵌 `react-native-webview`）。
    30| */

import { resolveCustomerServiceUrl } from '../api/appConfig';

/**
 * ⭐⭐ **取当前生效的客服链接**。
 *
 * @returns 后端 `kfserver`（合法 `http(s)://` 时）；否则 `null`（**不兜底**）。
 *
 * 非 React 环境（模块顶层 / 工具函数）用这个。
 */
export function getCustomerServiceUrl(): string | null {
  return resolveCustomerServiceUrl();
}
