/**
 * 在线客服 —— **App 内嵌 WebView** 打开客服官网
 *
 * ⚠️ **2026-11-19 用户需求** —— 「在线客服」改为在 **App 内部**打开客服网站
 *    （地址从后台 `GET /index/config` 的 `kfserver` 取），**不再跳系统浏览器**。
 *
 * ⭐⭐ **2026-11-24** —— 客服链接**不再写死**。
 *
 * ## 客服链接来源
 *
 * 后端 `GET /index/config` → `data.kfserver`。
 * ⚠️ 后端当前值是 `aaabbbccc`（**测试值，不是合法 URL**）
 *
 * ## ⭐⭐ **不兜底**（用户明确要求）
 *
 * 前端**不保留任何写死的客服链接** ⇒
 * - 后台给了合法 `http(s)://` 地址 ⇒ 就用它；
 * - 没给 / 给的不是合法 URL / 接口挂了 ⇒ **显示错误提示**，
 *   **不**偷偷用一个写死的旧地址顶上去。
 *
 * ⇒ **好处**：后台改客服域名，App **下次启动自动生效**，不用重新打包；
 *   后台配错时用户**看得见**，而不是被一个「看起来能用但其实是旧地址」的页面掩盖。
 *
 * ## 为什么用内嵌 WebView
 * 用户希望「客服页面在我们 App 里面打开，不跳浏览器」⇒ 用 `react-native-webview`
 * （项目已有 14.0.1，KLineChartWebView 在用）承载。
 *
 * ## ⚠️ 关键处理（踩过的坑）
 *
 * ### 1. 加载指示器**绝不能**盖住站点内容
 * 站点内部有自己的状态机（`正在接入客服…` / `连接中…` / `在线` / `连接失败`），
 * 而输入框能否打字取决于站点内部的 `x.value`（会话就绪标志）——
 * 会话没建立时站点会把输入框 `disabled`。
 *
 * ⇒ 之前的全屏 `absoluteFill` + `ActivityIndicator` 把站点状态文字整个盖住，
 *   用户只看到一个永远转圈的圈 ⇒ 误以为"卡死 / 跨域"。
 *   现在改成**右上角小圆点**（`pointerEvents="none"`，不占满屏、不覆盖内容）。
 *
 * ### 2. Web（H5）平台没有 `onLoadEnd`
 * `react-native-webview` **不支持 web**（`WebView.js` 里直接渲染红字
 * 「React Native WebView does not support this platform.」），
 * 所以 Web 端降级用 `<iframe>`。
 * ⇒ `<iframe>` **没有** `onLoadStart` / `onLoadEnd` ⇒ **不能**用 `loading` state
 *    驱动指示器，否则 H5 永远转圈。Web 端改用 React 的 `onLoad` 属性。
 *
 * ### 3. 站点状态 / 环境探针（诊断）
 * 站点是 Vue SPA，状态文字在 DOM 里；JS 异常只会打到 WebView 控制台（App 内看不到）。
 * ⇒ 通过 `injectedJavaScriptBeforeContentLoaded` 注入探针，
 *    用 `window.ReactNativeWebView.postMessage` 把
 *    「站点状态文字 + JS 错误 + 环境体检（localStorage / 网络可达性）」
 *    回传 RN ⇒ 一眼看出到底是「网络不通」「存储被禁」还是「站点会话没建立」。
 *
 * ### 4. 安全区（edge-to-edge）
 * 安卓 `targetSdkVersion: 36` ⇒ 强制 edge-to-edge，
 * 顶部留白必须加在**带背景色**的包裹层上，否则状态栏那一条会露出
 * `colors.bg`（灰），在页头下方形成「灰色断层」（见 `AGENTS.md` 4.1）。
 *
 * ### 5. 其它
 * - **混合内容**：客服站可能有 http 资源 ⇒ 开 `mixedContentMode="always"`。
 * - **返回键**：安卓物理返回 ⇒ 若 WebView 内还有历史则先后退，否则退出页面。
 * - **新窗口**：客服站若用 `window.open` 打开新页 ⇒ 在当前 WebView 内打开，不跳出 App。
 * - **Cookie / Storage**：站点把会话 token 存 `localStorage`（`kf_chatToken` 等），
 *   WebView 默认开启 `domStorageEnabled`；另开 `thirdPartyCookiesEnabled` 兜底。
 */
import React, { useCallback, useRef, useState } from 'react';
import { View, Text, StyleSheet, BackHandler, ActivityIndicator, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import WebView from 'react-native-webview';
import type {
  WebViewErrorEvent,
  WebViewHttpErrorEvent,
  WebViewMessageEvent,
  WebViewNavigation,
  WebViewOpenWindowEvent,
} from 'react-native-webview/lib/WebViewTypes';

import { useTheme } from '../theme/ThemeContext';
import { NavBar } from '../components/ui';
import { ScalePressable } from '../components/press';
import { useCustomerServiceUrl } from '../hooks/useAppConfig';
import { fetchIndexConfig } from '../api/appConfig';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList, 'CustomerServiceWeb'>;

/**
 * ⚠️ **2026-11-20** —— 屏蔽**无害的** JS 报错。
 *
 * ## 现象
 * 打开在线客服后，顶部诊断条出现：
 *     页面错误：Uncaught SyntaxError: Unexpected token '<'
 *
 * ## 根因（已实测客服站 `https://www.xsklaa.cn/`）
 * 站点首页 HTML 里有一行 `<script src="/wasm_exec.js"></script>`，
 * 但服务器上**没有这个文件** —— 路由把它 fallback 回了 `index.html`（SPA history fallback），
 * 于是浏览器把 **HTML 当成 JS 解析**，报 `Unexpected token '<'`。
 * （已用 `Invoke-WebRequest` 验证：`/wasm_exec.js` 返回 `Content-Type: text/html`，
 *   内容正是首页 HTML。）
 *
 * ## 结论
 * 这是**站点自身**的问题，与 App 无关，且**不影响**客服功能（该脚本是可选的 WASM 运行时）。
 * ⇒ 在探针里**过滤**掉「HTML 被当 JS 解析」这一类错误，诊断条不再弹出。
 */

/**
 * ⚠️ **可忽略的 JS 错误过滤器**
 *
 * 命中以下特征的错误**不计入**诊断：
 *  - `Unexpected token '<'` / `Unexpected token "<"` —— **HTML 被当成 JS 解析**
 *    （客服站 `/wasm_exec.js` 被 SPA fallback 回 index.html 引起）
 *  - 来自 `wasm_exec.js` 的任何错误（该文件在客服站上并不存在）
 */
function isIgnorableJsError(message: string): boolean {
  if (!message) return false;
  // 「HTML 当 JS 解析」这一类
  if (/Unexpected token\s*['"]?<['"]?/i.test(message)) return true;
  // 客服站不存在的 wasm_exec.js
  if (/wasm_exec\.js/i.test(message)) return true;
  return false;
}

/**
 * ⚠️ **注入到站点里的探针脚本**
 *
 * 上报三类信息（用 `window.ReactNativeWebView.postMessage`）：
 *  1. **JS 异常** —— WebView 控制台在 App 内看不到，只能靠这个。
 *     （⚠️ 无害的「HTML 当 JS 解析」类错误已被过滤，见 `isIgnorableJsError`）
 *  2. **站点状态文字** —— 站点是 Vue SPA，状态文字（"正在接入客服…"/"在线"/"连接失败"）
 *     在 DOM 里，透出来就知道是站点没接上，而不是 App 卡住。
 *  3. **环境体检** ——
 *     - localStorage 是否可用（站点把会话 token 存这儿，**不可用 ⇒ 输入框直接 disabled**）
 *     - crypto.randomUUID / crypto.subtle 是否可用
 *     - 到站点 API 的网络可达性
 */
const PROBE_SCRIPT = `
(function () {
  if (window.__hstProbe) { return true; }
  window.__hstProbe = true;
  window.__hstErrors = window.__hstErrors || [];

  /**
   * ⚠️ **可忽略的 JS 错误过滤器**（2026-11-20）
   * 命中「HTML 被当成 JS 解析」（客服站的 /wasm_exec.js 被 SPA fallback 回 index.html）
   * 或来自 wasm_exec.js 的错误 ⇒ 不上报，不打扰用户。
   */
  window.__hstIgnorable = function (msg) {
    if (!msg) { return false; }
    try {
      if (/Unexpected token\\s*['"]?<['"]?/i.test(msg)) { return true; }
      if (/wasm_exec\\.js/i.test(msg)) { return true; }
    } catch (e) {}
    return false;
  };

  function onError(e) {
    try {
      var msg =
        (e && e.message ? e.message : 'Error') +
          (e && e.filename ? ' @ ' + String(e.filename).split('/').pop() + ':' + (e.lineno || 0) : '');
      /**
       * ⚠️ **过滤无害错误**（2026-11-20）——
       * 「HTML 被当成 JS 解析」（客服站的 /wasm_exec.js 被 SPA fallback 回 index.html）
       * 不影响客服功能，不该弹到用户面前。
       */
      if (window.__hstIgnorable(msg)) { return; }
      window.__hstErrors.push(msg);
    } catch (_) {}
  }
  window.addEventListener('error', onError, true);
  window.addEventListener('unhandledrejection', function (e) {
    try {
      var r = e && e.reason;
      var msg = 'Promise: ' + ((r && (r.errMsg || r.message)) ? (r.errMsg || r.message) : String(r));
      if (window.__hstIgnorable(msg)) { return; }
      window.__hstErrors.push(msg);
    } catch (_) {}
  });

  function env() {
    var ls = 'unknown';
    try {
      localStorage.setItem('__hst_probe', '1');
      localStorage.removeItem('__hst_probe');
      ls = 'ok';
    } catch (e) {
      ls = 'blocked:' + (e && e.name ? e.name : 'err');
    }
    return {
      ls: ls,
      cookieLen: (function () { try { return document.cookie.length; } catch (e) { return -1; } })(),
      uuid: (function () { try { return typeof crypto !== 'undefined' && !!crypto.randomUUID; } catch (e) { return false; } })(),
      subtle: (function () { try { return typeof crypto !== 'undefined' && !!crypto.subtle; } catch (e) { return false; } })(),
      secure: (function () { try { return window.isSecureContext; } catch (e) { return null; } })(),
      origin: (function () { try { return location.origin; } catch (e) { return '?'; } })(),
      ua: (function () { try { return navigator.userAgent.slice(0, 70); } catch (e) { return '?'; } })(),
    };
  }

  function report() {
    try {
      if (!window.ReactNativeWebView) { return; }
      var txt = '';
      try { txt = (document.body && document.body.innerText) || ''; } catch (e) {}
      txt = txt.replace(/\\s+/g, ' ').trim().slice(0, 120);
      window.ReactNativeWebView.postMessage(JSON.stringify({
        kind: 'status',
        text: txt,
        errors: window.__hstErrors.slice(-3),
        env: env(),
      }));
    } catch (e) {}
  }

  /**
   * 网络可达性探测 —— 打一个**只读**接口（/live/cs/profile POST，无 token 也会返回 JSON），
   * 只看 HTTP 状态码，不带业务语义。
   */
  function netProbe() {
    try {
      var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var opt = { method: 'POST', headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ meta: {} }) };
      if (ctrl) { opt.signal = ctrl.signal; setTimeout(function(){ try{ctrl.abort();}catch(e){} }, 8000); }
      fetch('/live/cs/profile', opt).then(function (r) {
        window.__hstNet = 'http ' + r.status;
        report();
      }).catch(function (e) {
        window.__hstNet = 'fetch err: ' + (e && e.message ? e.message : String(e));
        report();
      });
    } catch (e) {
      window.__hstNet = 'probe failed';
    }
  }

  setTimeout(report, 500);
  setTimeout(report, 1800);
  setTimeout(report, 3500);
  setTimeout(netProbe, 1200);
  setInterval(report, 2500);
  return true;
})();
true;
`;

/** 站点状态里代表「异常」的关键词（命中才显示诊断条） */
const PROBLEM_KEYWORDS = ['连接失败', '接入', '重连', '失败', '已结束', '错误'];

export function CustomerServiceWebScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale } = useTheme();

  /**
   * ⭐⭐ **2026-11-24** —— 客服链接**从后台取**（`GET /index/config` 的 `kfserver`）。
   *
   * ## ⭐⭐ **不兜底**（用户明确要求）
   *
   * 后端给合法 `http(s)://` 地址 ⇒ 用后端的；
   * 没拉到 / 值非法（后端当前是 `aaabbbccc`）⇒ **`null`**
   * ⇒ 页面显示「客服链接未配置」错误态，**不**偷偷用写死的旧地址。
   *
   * ⚠️ 用 hook（不是常量）⇒ 后台配置拉回来后**自动**换 URL 并重渲染。
   */
  const customerServiceUrl = useCustomerServiceUrl();

  /**
   * ⭐⭐ **客服链接不可用** —— 后台没配 / 配的不是合法 URL。
   *
   * ⇒ 此时**不渲染** WebView（`source={{uri: null}}` 会让 WebView 崩 / 白屏）
   *    改为显示明确的错误态 + 「重试」。
   */
  const urlMissing = !customerServiceUrl;

  const webRef = useRef<WebView>(null);
  /**
   * 文档是否还在加载。
   * ⚠️ **只在原生端有意义** —— Web 端走 `<iframe>`，用 `onLoad` 属性单独控制。
   */
  const [loading, setLoading] = useState(true);
  /** 加载失败（原生端） */
  const [error, setError] = useState<string | null>(null);
  /** WebView 内是否还有可后退的历史 */
  const canGoBack = useRef(false);
  /** Web（H5）端 iframe 的 key —— 用于「重试」时强制重建 */
  const [iframeKey, setIframeKey] = useState(0);
  /** Web（H5）端 iframe 是否加载完成 */
  const [iframeLoaded, setIframeLoaded] = useState(false);
  /** 站点上报的状态文字（诊断） */
  const [siteStatus, setSiteStatus] = useState<string>('');
  /** 站点上报的 JS 错误（诊断） */
  const [siteErrors, setSiteErrors] = useState<string[]>([]);
  /** 环境体检结果（诊断） */
  const [siteEnv, setSiteEnv] = useState<string>('');

  /** 重新加载 */
  const reload = useCallback(() => {
    setError(null);
    setLoading(true);
    setSiteStatus('');
    setSiteErrors([]);
    setSiteEnv('');
    /**
     * ⚠️ **2026-11-24** —— 客服链接**不可用**时（后台没配 / 接口失败），
     *    「重试」应该**重新拉一次站点配置**，而不是 reload 一个空页面。
     */
    if (urlMissing) {
      void fetchIndexConfig(true);
      return;
    }
    if (Platform.OS === 'web') {
      /**
       * Web 端是 `<iframe>`，没有 ref ⇒ 通过改 `key` 强制重建 iframe。
       * `iframeKey` 变化 ⇒ React 卸载旧 iframe、挂载新 iframe ⇒ 重新请求。
       */
      setIframeLoaded(false);
      setIframeKey((k) => k + 1);
    } else {
      webRef.current?.reload();
    }
  }, [urlMissing]);

  /**
   * 安卓物理返回键 —— WebView 内有历史时**先后退**，否则退出页面。
   */
  React.useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (canGoBack.current) {
        webRef.current?.goBack();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, []);

  /**
   * ⚠️ **2026-11-19 用户需求** —— 右上角「浏览器打开」与加载失败态的
   *    「用浏览器打开」**都已删除**（不再引导用户跳出 App）。
   *    站点自己 `window.open` 的新窗口也**在当前 WebView 内打开**，
   *    不跳出 App。
   */

  /**
   * ⚠️ **这些回调必须用 `useCallback` + 显式类型单独声明**，
   *    不能写成 JSX 内联箭头函数 ——
   *    `WebView` 是泛型类 `WebView<P = undefined>`，
   *    内联回调的参数类型会与 props 泛型形成**循环推断**（TS7024）。
   */
  const handleOpenWindow = useCallback((e: WebViewOpenWindowEvent) => {
    /** 新窗口也在当前 WebView 内加载（不跳系统浏览器） */
    const url = e.nativeEvent.targetUrl;
    if (url) {
      webRef.current?.injectJavaScript(`window.location.href = ${JSON.stringify(url)}; true;`);
    }
  }, []);

  const handleNavStateChange = useCallback((nav: WebViewNavigation) => {
    canGoBack.current = nav.canGoBack;
  }, []);

  const handleLoadStart = useCallback(() => {
    setLoading(true);
  }, []);

  const handleLoadEnd = useCallback(() => {
    setLoading(false);
  }, []);

  /** 接收站点上报的状态 / 错误 / 环境体检 */
  const handleMessage = useCallback((e: WebViewMessageEvent) => {
    try {
      const payload = JSON.parse(e.nativeEvent.data);
      if (payload && payload.kind === 'status') {
        if (typeof payload.text === 'string') setSiteStatus(payload.text);
        if (Array.isArray(payload.errors)) {
          /**
           * ⚠️ **再过滤一次**（2026-11-20）——
           * 探针侧已经过滤过一次，这里做**兜底**（例如旧版探针 / 其它来源）。
           */
          const real = payload.errors.filter(
            (e: unknown): e is string => typeof e === 'string' && !isIgnorableJsError(e),
          );
          setSiteErrors(real);
        }
        if (payload.env) {
          const env = payload.env as {
            ls?: string;
            cookieLen?: number;
            uuid?: boolean;
            subtle?: boolean;
            secure?: boolean;
            origin?: string;
          };
          setSiteEnv(
            `存储:${env.ls} Cookie:${env.cookieLen} UUID:${env.uuid ? 'y' : 'n'} ` +
              `Subtle:${env.subtle ? 'y' : 'n'} Secure:${env.secure ? 'y' : 'n'} ${env.origin ?? ''}`,
          );
        }
      }
    } catch {
      /* 忽略非 JSON 消息 */
    }
  }, []);

  const handleError = useCallback((e: WebViewErrorEvent) => {
    setLoading(false);
    setError('客服页面加载失败，请检查网络后重试');
    console.warn('[CustomerServiceWeb] load error:', e.nativeEvent.description);
  }, []);

  const handleHttpError = useCallback(
    (e: WebViewHttpErrorEvent) => {
      // 只在主文档失败时才算错误，静态资源 404 不阻断
      if (e.nativeEvent.statusCode >= 400 && e.nativeEvent.url === customerServiceUrl) {
        setLoading(false);
        setError('客服页面加载失败，请稍后重试');
      }
    },
    [customerServiceUrl],
  );

  /** 当前是否该显示加载指示器（原生端） */
  const showSpinner = Platform.OS !== 'web' && loading && !error;

  /**
   * ⚠️ **诊断条内容** —— 只在**站点明确出问题**时显示，避免正常时干扰用户。
   * 判断依据（按优先级）：
   *  1. JS 异常
   *  2. 站点状态文字命中「连接失败 / 接入 / 重连 / 失败 / 已结束」
   *  3. `localStorage` 被禁（站点会把输入框 disable）
   */
  const problemText = (() => {
    if (siteErrors.length) {
      const last = siteErrors[siteErrors.length - 1];
      return `页面错误：${last}`;
    }
    if (siteStatus && PROBLEM_KEYWORDS.some((k) => siteStatus.includes(k))) {
      return siteStatus;
    }
    if (siteEnv && siteEnv.includes('存储:blocked')) {
      return '客服组件无法使用本机存储，功能不可用';
    }
    return '';
  })();

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      {/**
       * ⚠️ **安全区（edge-to-edge）** —— 留白必须加在**带背景色**的包裹层上，
       *    否则状态栏那一条会露出 `colors.bg`（灰），在页头下方形成「灰色断层」。
       */}
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title="在线客服" onBack={() => navigation.goBack()} />

        {/**
         * ⚠️ **站点状态诊断条** —— 只在站点**明确出问题**时显示。
         * 站点自己是 Vue SPA，状态文字（"正在接入客服…"/"连接失败"）在 DOM 里，
         * 这里把它透出来 ⇒ 一眼就知道是站点没接上，而不是 App 卡住。
         */}
        {problemText ? (
          <View style={[st.diagBar, { backgroundColor: colors.card, borderBottomColor: colors.line }]}>
            <Text style={[st.diagText, { color: colors.t3, fontSize: 11 * fontScale }]} numberOfLines={2}>
              {problemText}
            </Text>
          </View>
        ) : null}
      </View>

      <View style={st.webWrap}>
        {/**
         * ⭐⭐ **2026-11-24** —— **客服链接不可用**（后台没配 / 配的不是合法 URL）。
         *
         * ## ⭐⭐ **不兜底**（用户明确要求）
         *
         * 前端**不再保留任何写死的客服链接** ⇒ 这里显示明确的错误态，
         * 而不是偷偷打开一个「看起来能用但其实是旧地址」的页面。
         *
         * ⚠️ 此时**不渲染** WebView / iframe（`uri` 为空会白屏 / 报错）。
         */}
        {urlMissing ? (
          <View style={st.errWrap}>
            <Text style={[st.errText, { color: colors.t3, fontSize: 13.5 * fontScale }]}>
              客服链接未配置或暂不可用，请稍后重试
            </Text>
            <View style={st.errBtns}>
              <ScalePressable
                onPress={reload}
                scale={0.96}
                duration={120}
                style={[st.errBtn, { borderColor: colors.ac }]}
              >
                <Text style={{ color: colors.ac, fontSize: 13 * fontScale }}>重试</Text>
              </ScalePressable>
            </View>
          </View>
        ) : null}

        {/**
         * ⚠️ **加载指示器 —— 必须「非阻塞」**
         *
         * 之前用全屏 `absoluteFill` 的 `ActivityIndicator`，把站点自己的状态文字
         * （"正在接入客服…"/"连接中…"/"在线"/"连接失败"）整个盖住了，
         * 用户只看到一个永远转圈的圈 ⇒ 误以为页面卡死。
         *
         * 现在改成**右上角小圆点 + 不占满屏 + pointerEvents="none"**，
         * 站点内容始终可见。
         */}
        {showSpinner ? (
          <View style={st.spinnerWrap} pointerEvents="none">
            <ActivityIndicator size="small" color={colors.ac} />
          </View>
        ) : null}

        {error ? (
          /** 加载失败态 */
          <View style={st.errWrap}>
            <Text style={[st.errText, { color: colors.t3, fontSize: 13.5 * fontScale }]}>
              {error}
            </Text>
            {/**
             * ⚠️ **2026-11-19 用户需求** —— 加载失败态**只保留「重试」**，
             *    删除「用浏览器打开」（不再引导用户跳出 App）。
             */}
            <View style={st.errBtns}>
              <ScalePressable
                onPress={reload}
                scale={0.96}
                duration={120}
                style={[st.errBtn, { borderColor: colors.ac }]}
              >
                <Text style={{ color: colors.ac, fontSize: 13 * fontScale }}>重试</Text>
              </ScalePressable>
            </View>
          </View>
        ) : null}

        {/**
         * ⚠️ **Web（H5）平台** —— `react-native-webview` **不支持 web**，
         *    直接渲染会显示红字「React Native WebView does not support this platform.」。
         * ⇒ Web 端改用 `<iframe>`（RN Web 支持 `iframe` 标签）。
         *
         * ⚠️ `<iframe>` **没有** `onLoadStart`/`onLoadEnd` ⇒ 用 React 的 `onLoad` 属性。
         *    且**不能**用 `loading` state（永远为 true ⇒ 无限转圈）。
         *
         * ⚠️ **2026-11-24** —— `customerServiceUrl` 为 `null` 时**不渲染**（否则白屏）。
         */}
        {urlMissing ? null : Platform.OS === 'web' ? (
          <iframe
            key={`${iframeKey}-${customerServiceUrl}`}
            title="在线客服"
            src={customerServiceUrl as string}
            onLoad={() => setIframeLoaded(true)}
            style={{
              flex: 1,
              width: '100%',
              height: '100%',
              border: 'none',
              background: '#FFFFFF',
            }}
          />
        ) : (
          <WebView
            ref={webRef as any}
            source={{ uri: customerServiceUrl as string }}
            style={st.web}
            originWhitelist={['*']}
            /**
             * 客服站可能引用 http 资源（混合内容）⇒ 放开。
             * 安卓上 `mixedContentMode="always"` 等价于 `MIXED_CONTENT_ALWAYS_ALLOW`。
             */
            mixedContentMode="always"
            javaScriptEnabled
            domStorageEnabled
            /**
             * ⚠️ 站点把会话 token 存在 `localStorage`（`kf_chatToken` 等），
             *    少数安卓 ROM 默认关闭第三方 Cookie ⇒ 显式打开兜底。
             */
            thirdPartyCookiesEnabled
            /** 站点有新消息提示音（`ding.wav`）⇒ 允许自动播放 */
            mediaPlaybackRequiresUserAction={false}
            allowsInlineMediaPlayback
            /** ⚠️ 站点 JS 异常在 App 内看不到 ⇒ 注入探针上报 */
            injectedJavaScriptBeforeContentLoaded={PROBE_SCRIPT}
            onMessage={handleMessage}
            /** 站内新窗口（window.open）在当前 WebView 内打开 */
            onOpenWindow={handleOpenWindow}
            onNavigationStateChange={handleNavStateChange}
            onLoadStart={handleLoadStart}
            onLoadEnd={handleLoadEnd}
            onError={handleError}
            onHttpError={handleHttpError}
            startInLoadingState={false}
          />
        )}

        {/**
         * ⚠️ Web 端的加载提示 —— 放在 iframe **下方**（不覆盖内容），
         *    且 iframe `onLoad` 后立刻消失。
         */}
        {Platform.OS === 'web' && !iframeLoaded ? (
          <View style={st.webLoadingBar} pointerEvents="none">
            <ActivityIndicator size="small" color={colors.ac} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  webWrap: { flex: 1 },
  web: { flex: 1, backgroundColor: '#FFFFFF' },
  /**
   * ⚠️ **非阻塞**的加载指示器 —— 右上角小圆点，**不覆盖**站点内容。
   */
  spinnerWrap: {
    position: 'absolute',
    right: 12,
    top: 12,
    zIndex: 10,
  },
  /** Web 端 iframe 底部的加载条（不覆盖内容） */
  webLoadingBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 12,
    alignItems: 'center',
  },
  /** 顶部站点状态诊断条 */
  diagBar: {
    paddingHorizontal: 16,
    paddingBottom: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  diagText: { lineHeight: 16 },
  errWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  errText: { textAlign: 'center', marginBottom: 16 },
  errBtns: { flexDirection: 'row', gap: 12 },
  errBtn: {
    paddingHorizontal: 20,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
  },
});
