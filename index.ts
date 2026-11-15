/**
 * ⚠️ **Android 冷启动白屏修复（2026-11-16）**
 *
 * ## 问题
 *
 * APK 冷启动时会闪**约 1 秒白屏**：
 * 系统拉起 `MainActivity` → 加载 Hermes 引擎 → 解析 `index.android.bundle`
 * → 执行 React 挂载 —— 这一整段（1 秒左右）**原生层已经画完、JS 层还没出画面**，
 * 窗口背景只有白色 ⇒ 用户看到白屏一闪。
 *
 * ## 根因（⚠️ 容易误判的地方）
 *
 * `app.json` 里原先写的是：
 * ```json
 * "plugins": ["expo-splash-screen"]     // ← 字符串，没有 props
 * ```
 * `expo-splash-screen` 插件的入口是：
 * ```ts
 * const withSplashScreen: ConfigPlugin<Props | null> = (config, props) => {
 *   if (props != null) {
 *     // ← 只有传了 props 才生成原生资源！
 *   }
 *   return config;
 * };
 * ```
 * ⇒ **字符串写法 ⇒ `props === null` ⇒ 整个原生启动屏逻辑压根没生成**
 *   （`MainActivity` 里没有 `SplashScreenManager.registerOnActivity(this)`，
 *   `styles.xml` 里 `Theme.App.SplashScreen` 仍是模板默认的白底小图标）
 * ⇒ 冷启动只能显示白底 ⇒ **那一秒白屏**。
 *
 * ## 现在怎么修的
 *
 * 1. `app.json` 里把插件改成**带 props 的对象**，并指向工作区的 `go.png`
 *    （见 `scripts/_gen-splash-go.cjs` 生成的各密度小图）
 *    ⇒ prebuild 会生成 `Theme.App.SplashScreen`（`parent="Theme.SplashScreen"`）
 *      + `splashscreen_logo` 各密度资源 + `MainActivity` 的 `registerOnActivity`。
 * 2. 本文件在**全局作用域**调用 `SplashScreen.preventAutoHideAsync()`
 *    ⇒ 原生启动屏**不会自动消失**，一直撑到 JS 主动 `hide()`。
 * 3. `src/App.tsx` 在**首帧真正画出来之后**才调 `SplashScreen.hide()`
 *    ⇒ 白屏彻底消失，衔接无缝。
 *
 * ⚠️ **必须在全局作用域调用 `preventAutoHideAsync()`** ——
 *   放进 React 组件里会太晚（原生启动屏已经自动隐藏了），起不到作用。
 */
import * as SplashScreen from 'expo-splash-screen';
import { registerRootComponent } from 'expo';
import App from './src/App';

/**
 * 拦住原生启动屏，直到 JS 首帧渲染完成再手动隐藏。
 *
 * - Web 端：`expo-splash-screen` 的 web 实现是 no-op ⇒ 不影响。
 * - Expo Go：原生模块不存在 ⇒ `preventAutoHideAsync` 内部已做空保护。
 * - 重复调用安全：原生侧是幂等的布尔标记。
 */
void SplashScreen.preventAutoHideAsync();

// registerRootComponent 调用 AppRegistry.registerComponent('main', () => App)
// 并确保在 Expo Go / 原生构建中都能正确初始化。
registerRootComponent(App);
