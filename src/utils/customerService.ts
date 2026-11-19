/**
 * 在线客服 —— 打开**系统浏览器**的客服网址
 *
 * ⚠️ **2026-11-19 用户需求** —— 「在线客服」不再进 App 内的聊天页，
 *    改为**弹出系统浏览器**打开客服官网 `https://www.xsklaa.cn/`。
 *
 * ## 覆盖的入口
 * - 「我的」宫格 → 在线客服
 * - 「市场」宫格 → 在线客服（A股 / 港股 / 美股）
 * - 「资产」页右上角 → 客服图标
 * - 「开户」落地页 / 资产页 → 一键联系客服
 * - 「帮助中心」→ 在线客服
 *
 * ## 为什么用 `Linking.openURL`
 * `Linking.openURL` 走系统 Intent（安卓）/ `UIApplication`（iOS）
 * ⇒ **唤起设备本地的默认浏览器**，而不是 App 内置 WebView。
 * ⇒ 用户看到的是真正的浏览器页面（可登录、可跳转客服系统）。
 */
import { Linking } from 'react-native';

/** 客服官网 */
export const CUSTOMER_SERVICE_URL = 'https://www.xsklaa.cn/';

/**
 * 打开客服官网（系统浏览器）
 *
 * @param onError 打开失败时的回调（一般是 `showToast`）
 */
export function openCustomerService(onError?: (msg: string) => void): void {
  Linking.openURL(CUSTOMER_SERVICE_URL)
    .then(() => {
      /* 打开成功，无需处理 */
    })
    .catch(() => {
      if (onError) onError('无法打开客服页面，请稍后重试');
    });
}
