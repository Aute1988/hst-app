/**
 * 在线客服 —— **App 内嵌 WebView** 打开客服官网
 *
 * ⚠️ **2026-11-19 用户需求** —— 「在线客服」改为在 **App 内部**打开客服网站
 *    `https://www.xsklaa.cn/`，**不再跳系统浏览器**。
 *
 * ## 为什么用内嵌 WebView
 * 用户希望「客服页面在我们 App 里面打开，不跳浏览器」⇒ 用 `react-native-webview`
 * （项目已有 14.0.1，KLineChartWebView 在用）承载。
 *
 * ## 关键处理
 * - **安全区**：安卓 edge-to-edge ⇒ 顶部留白加在**带背景色**的包裹层上（与页面头部一致），
 *   否则状态栏那一条会露出 `colors.bg`（灰），在页头下方形成「灰色断层」（见 `AGENTS.md` 4.1）。
 * - **加载失败**：显示错误态 + 「重试」/「用浏览器打开」两个出口。
 * - **混合内容**：客服站可能有 http 资源 ⇒ 开 `mixedContentMode="always"`。
 * - **返回键**：安卓物理返回 ⇒ 若 WebView 内还有历史则先后退，否则退出页面。
 * - **新窗口**：客服站若用 `window.open` 打开新页 ⇒ `onOpenWindow` 里用系统浏览器兜底。
 */
import React, { useCallback, useRef, useState } from 'react';
import { View, Text, StyleSheet, BackHandler, Linking, ActivityIndicator, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import WebView from 'react-native-webview';
import type {
  WebViewErrorEvent,
  WebViewHttpErrorEvent,
  WebViewNavigation,
  WebViewOpenWindowEvent,
} from 'react-native-webview/lib/WebViewTypes';

import { useTheme } from '../theme/ThemeContext';
import { NavBar } from '../components/ui';
import { ScalePressable } from '../components/press';
import { CUSTOMER_SERVICE_URL } from '../utils/customerService';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList, 'CustomerServiceWeb'>;

export function CustomerServiceWebScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale } = useTheme();

  const webRef = useRef<WebView>(null);
  /** 加载中 */
  const [loading, setLoading] = useState(true);
  /** 加载失败 */
  const [error, setError] = useState<string | null>(null);
  /** WebView 内是否还有可后退的历史 */
  const canGoBack = useRef(false);

  /** 重新加载 */
  const reload = useCallback(() => {
    setError(null);
    setLoading(true);
    webRef.current?.reload();
  }, []);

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

  /** 打开系统浏览器（兜底出口） */
  const openInBrowser = useCallback(() => {
    Linking.openURL(CUSTOMER_SERVICE_URL).catch(() => {
      /* 打不开就静默忽略 —— 用户已经手动点了浏览器 */
    });
  }, []);

  /**
   * ⚠️ **这些回调必须用 `useCallback` + 显式类型单独声明**，
   *    不能写成 JSX 内联箭头函数 ——
   *    `WebView` 是泛型类 `WebView<P = undefined>`，
   *    内联回调的参数类型会与 props 泛型形成**循环推断**（TS7024）。
   */
  const handleOpenWindow = useCallback((e: WebViewOpenWindowEvent) => {
    Linking.openURL(e.nativeEvent.targetUrl).catch(() => {});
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

  const handleError = useCallback((e: WebViewErrorEvent) => {
    setLoading(false);
    setError('客服页面加载失败，请检查网络后重试');
    console.warn('[CustomerServiceWeb] load error:', e.nativeEvent.description);
  }, []);

  const handleHttpError = useCallback((e: WebViewHttpErrorEvent) => {
    // 只在主文档失败时才算错误，静态资源 404 不阻断
    if (e.nativeEvent.statusCode >= 400 && e.nativeEvent.url === CUSTOMER_SERVICE_URL) {
      setLoading(false);
      setError('客服页面加载失败，请稍后重试');
    }
  }, []);

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      {/**
       * ⚠️ **安全区（edge-to-edge）** —— 留白必须加在**带背景色**的包裹层上，
       *    否则状态栏那一条会露出 `colors.bg`（灰），在页头下方形成「灰色断层」。
       */}
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar
          title="在线客服"
          onBack={() => navigation.goBack()}
          right={
            /**
             * 右上角「浏览器打开」—— 万一客服站有 App 内搞不定的东西
             * （跳外部 App / 支付 / 下载），用户可以手动转到系统浏览器。
             */
            <ScalePressable
              onPress={openInBrowser}
              scale={0.92}
              duration={120}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="在浏览器中打开"
            >
              <Text style={{ color: colors.t3, fontSize: 12.5 * fontScale }}>浏览器打开</Text>
            </ScalePressable>
          }
        />
      </View>

      <View style={st.webWrap}>
        {/* 加载中指示器 */}
        {loading && !error ? (
          <View style={st.loadingWrap} pointerEvents="none">
            <ActivityIndicator size="large" color={colors.ac} />
          </View>
        ) : null}

        {error ? (
          /** 加载失败态 */
          <View style={st.errWrap}>
            <Text style={[st.errText, { color: colors.t3, fontSize: 13.5 * fontScale }]}>
              {error}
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
              <ScalePressable
                onPress={openInBrowser}
                scale={0.96}
                duration={120}
                style={[st.errBtn, { borderColor: colors.line }]}
              >
                <Text style={{ color: colors.t3, fontSize: 13 * fontScale }}>用浏览器打开</Text>
              </ScalePressable>
            </View>
          </View>
        ) : null}

        {/**
         * ⚠️ **Web（H5）平台** —— `react-native-webview` **不支持 web**，
         *    直接渲染会显示红字「React Native WebView does not support this platform.」。
         * ⇒ Web 端改用 `<iframe>`（RN Web 支持 `iframe` 标签）。
         */}
        {Platform.OS === 'web' ? (
          <iframe
            title="在线客服"
            src={CUSTOMER_SERVICE_URL}
            style={{
              flex: 1,
              width: '100%',
              height: '100%',
              border: 'none',
              background: '#FFFFFF',
              opacity: error ? 0 : 1,
            }}
          />
        ) : (
          <WebView
            ref={webRef as any}
            source={{ uri: CUSTOMER_SERVICE_URL }}
            style={[st.web, error ? { opacity: 0 } : null]}
            originWhitelist={['*']}
            /**
             * 客服站可能引用 http 资源（混合内容）⇒ 放开。
             * 安卓上 `mixedContentMode="always"` 等价于 `MIXED_CONTENT_ALWAYS_ALLOW`。
             */
            mixedContentMode="always"
            javaScriptEnabled
            domStorageEnabled
            /** 站内新窗口（window.open）用系统浏览器兜底 */
            onOpenWindow={handleOpenWindow}
            onNavigationStateChange={handleNavStateChange}
            onLoadStart={handleLoadStart}
            onLoadEnd={handleLoadEnd}
            onError={handleError}
            onHttpError={handleHttpError}
            startInLoadingState={false}
          />
        )}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  webWrap: { flex: 1 },
  web: { flex: 1, backgroundColor: '#FFFFFF' },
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
  loadingWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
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
