/**
 * ⚠️ **iOS ATS 白名单插件** —— 允许访问 `http://` 明文后端。
 *
 * ## 为什么必须有这个插件（2026-11-12 实测）
 *
 * Expo SDK 58 的 iOS 模板 `Info.plist` 里写的是：
 * ```xml
 * <key>NSAppTransportSecurity</key>
 * <dict>
 *   <key>NSAllowsArbitraryLoads</key>
 *   <false/>          <!-- ← 默认禁止明文 HTTP -->
 *   <key>NSAllowsLocalNetworking</key>
 *   <true/>
 * </dict>
 * ```
 *
 * ⇒ iOS 上 `fetch('http://159.75.129.77:89/...')` 会被系统**直接拦掉**，
 *   RN 侧只看到「网络异常」⇒ **注册 / 登录 / 获取机构码全部失败**，
 *   而 Android 侧开了 `usesCleartextTraffic` 所以正常 ⇒ 表现为「安卓行、iPhone 不行」。
 *
 * ⚠️ 之前只在 `app.json` 的 `ios.infoPlist` 里写了 `NSAppTransportSecurity`，
 *   但 Expo 的 base mod（`withIosBaseMods`）会用**模板值**做浅合并，
 *   `NSAppTransportSecurity` 是**整块替换**的 ⇒ 一旦模板/插件顺序变化就可能被覆盖回 `false`。
 *
 * ⇒ 这里用**独立 config plugin** 在 prebuild 的**最后一步**强制写死，
 *   保证产物的 `Info.plist` 里一定是 `NSAllowsArbitraryLoads = true`。
 *
 * ## 正式环境
 *
 * 后端切 HTTPS 后，**删掉本插件**并移除 `app.json` 里的 `NSAppTransportSecurity` 即可。
 */
import {
  ConfigPlugin,
  withInfoPlist,
} from '@expo/config-plugins';

/**
 * ⚠️ **允许明文访问的主机**（2026-11-22 更新）。
 *
 * ⚠️ **2026-11-22**：后端已切回 **HTTPS**（`https://api.hoor8.cn`），
 * 客服站也是 HTTPS（`https://kf.threekefu.cn/`）⇒ 业务请求**不再需要**明文放行。
 *
 * 但这里**保留** `NSAllowsArbitraryLoads = true`（主开关）与名单，
 * 原因：
 *  ① 客服站 / 行情图等第三方资源可能引用 http 资源；
 *  ② 后端哪天改回 http，不必再改插件重新出包。
 *
 * `localhost` 保留用于本地联调。
 */
const PLAINTEXT_HOSTS = ['localhost'];

const withAtts: ConfigPlugin = (config) =>
  withInfoPlist(config, (cfg) => {
    const ats = (cfg.modResults as any).NSAppTransportSecurity ?? {};

    cfg.modResults.NSAppTransportSecurity = {
      ...ats,
      // ⚠️ 主开关：允许任意明文 HTTP（后端目前是 http 明文）
      NSAllowsArbitraryLoads: true,
      // 局域网调试
      NSAllowsLocalNetworking: true,
      // ⚠️ 例外域名单（按主机）—— 即使将来主开关被改回 false，这些域名仍可明文访问
      NSExceptionDomains: {
        ...(ats.NSExceptionDomains ?? {}),
        ...Object.fromEntries(
          PLAINTEXT_HOSTS.map((h) => [
            h,
            {
              NSExceptionAllowsInsecureHTTPLoads: true,
              NSIncludesSubdomains: true,
            },
          ]),
        ),
      },
    };

    return cfg;
  });

export default withAtts;
