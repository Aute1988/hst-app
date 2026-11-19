/**
 * 在线客服 —— **在 App 内打开**客服官网
 *
 * ⚠️ **2026-11-19 用户需求**（演进）——
 *   1. 初版：所有「在线客服」入口用 `Linking.openURL` 跳**系统浏览器**。
 *   2. 现版：改为在 **App 内部**打开（内嵌 WebView），**不跳浏览器**。
 *
 * ## 实现
 * 走 `CustomerServiceWebScreen`（内嵌 `react-native-webview`），
 * 地址 `https://www.xsklaa.cn/`。
 *
 * ## 为什么保留 `Linking.openURL`
 * 客服站若跳出 App 内打不开的东西（跳外部 App / 支付 / 下载），
 * 内嵌页右上角提供「浏览器打开」出口 ⇒ 这里保留导出供页面内兜底使用。
 */
import { Linking } from 'react-native';

/** 客服官网 */
export const CUSTOMER_SERVICE_URL = 'https://www.xsklaa.cn/';

/**
 * 用**系统浏览器**打开客服官网。
 *
 * ⚠️ 这是「App 内打不开」时的**兜底出口**（内嵌页右上角 / 加载失败态的按钮），
 *    正常入口请用 `navigate('CustomerServiceWeb')`。
 */
export function openCustomerServiceInBrowser(onError?: (msg: string) => void): void {
  Linking.openURL(CUSTOMER_SERVICE_URL)
    .then(() => {
      /* 打开成功，无需处理 */
    })
    .catch(() => {
      if (onError) onError('无法打开客服页面，请稍后重试');
    });
}
