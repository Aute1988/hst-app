/**
 * 在线客服 —— **在 App 内打开**客服官网
 *
 * ⚠️ **2026-11-19 用户需求**（演进）——
 *   1. 初版：所有「在线客服」入口用 `Linking.openURL` 跳**系统浏览器**。
 *   2. 二版：改为在 **App 内部**打开（内嵌 WebView），**不跳浏览器**。
 *   3. 三版：内嵌页里的「浏览器打开」按钮也**全部删除** ⇒
 *      页面里不再有任何引导跳出 App 的出口。
 *
 * ⚠️ **2026-11-22 更换客服域名** —— 从 `https://www.xsklaa.cn/` 改为
 *   `https://kf.threekefu.cn/?merchant=xiaobai`。
 *
 * 实测（`Invoke-WebRequest`）：200，`text/html`，仍是同一个 Vue SPA
 * （首页里有 `<script src="/wasm_exec.js"></script>`，该文件不存在 ⇒ 被 SPA
 * fallback 回 index.html ⇒ 浏览器报 `Unexpected token '<'`。
 *  ⇒ 这条**无害**错误已被 `CustomerServiceWebScreen` 的探针过滤器屏蔽。
 *
 * ## 实现
 * 走 `CustomerServiceWebScreen`（内嵌 `react-native-webview`）。
 */

/**
 * 客服官网。
 *
 * ⚠️ **注意**：带 `?merchant=xiaobai` 查询参数（商户标识），**不要丢**。
 */
export const CUSTOMER_SERVICE_URL = 'https://kf.threekefu.cn/?merchant=xiaobai';
