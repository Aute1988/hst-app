import React, { useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { ThemeProvider, useTheme } from './theme/ThemeContext';
import { IconSemanticsProvider } from './icons/IconContext';
import { ToastProvider } from './components/toast';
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
                <RootNavigator />
              </SessionGate>
            </ToastProvider>
          </IconSemanticsProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
