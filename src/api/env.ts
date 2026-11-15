/**
 * ⚠️ **HTTP 实现切换（环境变量）** —— 2026-11-15
 *
 * ## 背景（实测）
 *
 * RN 0.88 + `newArchEnabled: true` 的**内置 fetch**（新架构网络栈）
 * 在 **multipart/form-data 上传**上有问题：
 *
 * ```
 * POST /files/upload  ← 后端 nginx 日志里**从未出现**
 * ```
 * ⇒ 请求根本没发出去，客户端直接抛 `TypeError: Network request failed`
 * ⇒ 前端显示「网络异常」。
 *
 * （普通 JSON 请求 `/market/quotes` 等**完全正常** ⇒ 只有 multipart 挂。）
 *
 * ## 方案
 *
 * 提供一个**基于 `XMLHttpRequest`** 的 fetch 实现（RN 内置 XHR，
 * 走的还是老的那套网络栈，multipart 支持完善），
 * 通过环境变量 `EXPO_PUBLIC_USE_LEGACY_FETCH` 切换：
 *
 * | 值 | 行为 |
 * |---|---|
 * | `1` / `true` | 全部请求走 **XHR 版 fetch**（旧版网络栈） |
 * | 未设置 / `0` | 走 **RN 内置 fetch**（新架构） |
 *
 * ⚠️ Expo 会把 `EXPO_PUBLIC_*` 变量**内联进 bundle**，运行时可直接读到，
 *    不需要额外配置（`.env.production` 文件即可）。
 */

/**
 * ⚠️ **必须用静态属性访问** —— Expo 的 babel 插件只内联
 *    `process.env.EXPO_PUBLIC_XXX` 这种**字面量**写法；
 *    写成 `process.env[name]` 动态取值 ⇒ **不会**被内联 ⇒ 运行时拿到 undefined。
 */
const RAW = process.env.EXPO_PUBLIC_USE_LEGACY_FETCH;

/** 是否启用旧版（XHR）fetch */
export const USE_LEGACY_FETCH = (() => {
  const v = String(RAW ?? '').trim().toLowerCase();
  return v === '1' || v === 'true' || v === 'yes' || v === 'on';
})();
