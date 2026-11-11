import React, { useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { ThemeProvider, useTheme } from './theme/ThemeContext';
import { IconSemanticsProvider } from './icons/IconContext';
import { ToastProvider } from './components/toast';
import { ErrorBoundary } from './components/ErrorBoundary';
import { RootNavigator } from './navigation/RootNavigator';
import { SplashScreen } from './screens/SplashScreen';
import { useSessionBootstrap } from './hooks/useSession';

/** 状态栏主题跟随应用主题 */
function ThemedStatusBar() {
  const { isDark } = useTheme();
  return <StatusBar style={isDark ? 'light' : 'dark'} />;
}

/**
 * ⚠️ **后端接入** —— 会话引导（恢复 token / 同步资料 / 同步交易权限）。
 *
 * 不阻塞启动，网络失败时静默降级。
 */
function SessionGate({ children }: { children: React.ReactNode }) {
  useSessionBootstrap();
  return <>{children}</>;
}

export default function App() {
  const [booted, setBooted] = useState(false);

  if (!booted) {
    return (
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SafeAreaProvider>
          <ThemeProvider>
            <IconSemanticsProvider>
              <StatusBar style="light" />
              <SplashScreen onFinish={() => setBooted(true)} />
            </IconSemanticsProvider>
          </ThemeProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <IconSemanticsProvider>
            <ThemedStatusBar />
            <ToastProvider>
              <SessionGate>
                {/**
                 * ⚠️ **全局错误边界**（2026-11-12）。
                 *
                 * 用户反馈「APP 端点击指数…多点几次就闪退」——
                 * 根因是指数成分股接口对美股指数返回了**缺字段**的数据，
                 * 页面渲染期抛 `TypeError` ⇒ 无边界时 RN 会**杀掉进程**（闪退），
                 * 且导航栈与原生栈不同步 ⇒ 表现为「回退时自动又跳回去」。
                 *
                 * ⇒ 这里兜住所有渲染异常，**保证 APP 不再闪退**。
                 */}
                <ErrorBoundary>
                  <RootNavigator />
                </ErrorBoundary>
              </SessionGate>
            </ToastProvider>
          </IconSemanticsProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
