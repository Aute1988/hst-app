import React, { useEffect, useState } from 'react';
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
import {
  setRemoteQuoteFetcher,
  startRemotePolling,
  stopRemotePolling,
} from './hooks/useLiveQuotes';
import * as api from './api';
import { safeQuotes } from './api/market';
import { applyRemoteQuotes } from './api/remoteCache';
import { isAuditMode } from './utils/audit';

/**
 * ⚠️ **后端接入（2026-11-12）** —— 接入**真实行情轮询**。
 *
 * ## 为什么必须有这一层
 *
 * `useLiveQuotes` 的 `tick()` 原本用 `Math.random()` 造「实时价格」——
 * 用户看到的跳动是**随机数**，不是后端数据。
 *
 * ⇒ 现在由本组件把 `safeQuotes`（`GET /market/quotes`）注入进去，
 *    每 8 秒拉一次真实行情写入价格表；一旦拿到真实价，
 *    本地随机跳动**自动停用**（见 `useLiveQuotes.ts`）。
 */
function LiveQuotesGate({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    if (isAuditMode()) return;
    setRemoteQuoteFetcher(async (mkt) => {
      const list = await safeQuotes(mkt);
      return list.map((q) => ({ code: q.code, p: q.p }));
    });
    startRemotePolling();
    return () => {
      stopRemotePolling();
      setRemoteQuoteFetcher(null);
    };
  }, []);
  return <>{children}</>;
}

/**
 * ⚠️ **后端标的清单预热**（2026-11-12）。
 *
 * ## 为什么需要
 *
 * 列表类页面（选股器 / 搜索建议 / 榜单 / 两融 / 大宗交易 / ADR / 盘前盘后）
 * 的标的清单**以后端为准**（`src/data/backendUniverse.ts`）。
 *
 * 但若只在「进入某个页面时」才拉该市场的行情，则：
 * - 第一次进入时清单是空的 ⇒ 白屏；
 * - 未访问过的市场，其标的永远不在清单里。
 *
 * ⇒ **启动时一次性拉全市场行情**（`market` 不传 = 全部，51 条），
 *    把三个市场的标的**一次性**登记进清单。
 *
 * ⚠️ 不阻塞渲染（后台拉取，拉到就通知订阅者重渲染）。
 */
function BackendUniverseGate({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.market
      .fetchQuotes()
      .then((list) => {
        if (!alive) return;
        applyRemoteQuotes(list ?? []);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return <>{children}</>;
}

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
                  <BackendUniverseGate>
                    <LiveQuotesGate>
                      <RootNavigator />
                    </LiveQuotesGate>
                  </BackendUniverseGate>
                </ErrorBoundary>
              </SessionGate>
            </ToastProvider>
          </IconSemanticsProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
