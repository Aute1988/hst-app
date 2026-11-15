import React, { useEffect, useState, useSyncExternalStore } from 'react';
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
  setLivePrices,
} from './hooks/useLiveQuotes';
import * as api from './api';
import { safeQuotes } from './api/market';
import { applyRemoteQuotes } from './api/remoteCache';
import * as pushParser from './api/pushParser';
import { emitUserMessage } from './api/userMessageBus';
import {
  getBackendStockCodes,
  subscribeUniverse,
  getUniverseVersion,
} from './data/backendUniverse';
import { useAppStore } from './store/useAppStore';
import { isAuditMode } from './utils/audit';

/**
 * ⭐ **v2.6：Socket 推送接入**（2026-11-12）
 *
 * ## 为什么需要
 *
 * v2.6 新增了 **Socket RPC**（`ws://host:2348/api`）与 `POST /user/sub`
 * （触发后端 sina/tx 行情推送）。之前前端**完全没有接**，
 * 只有 8 秒一次的 HTTP 轮询 ⇒ 行情更新有最多 8 秒延迟。
 *
 * ## 现在做什么
 *
 * 1. 连接 Socket（拿服务端下发的 `linkId`）；
 * 2. 对**后端已返回的标的**调用 `POST /user/sub` 注册推送；
 * 3. 收到推送消息时写入价格表（`setLivePrices`）。
 *
 * ⚠️ **降级策略** —— Socket 不可用时**自动退回 HTTP 轮询**
 *    （轮询一直保留，两条通道并存，互为备份）。
 */
function SocketGate({ children }: { children: React.ReactNode }) {
  /**
   * ⚠️ 依赖**后端清单版本号** —— 清单是异步拉回来的，
   *   Socket 连上时可能还一个标的都没有 ⇒ 清单就绪后要**重新订阅**。
   */
  const universeVersion = useSyncExternalStore(
    subscribeUniverse,
    getUniverseVersion,
    getUniverseVersion,
  );
  /** 登录态 —— token 恢复后需要重新订阅（首次连接时 token 可能还没恢复） */
  const logged = useAppStore((s) => s.user.logged);

  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;

    /**
     * 推送消息 → 写入价格表。
     *
     * ⭐ **2026-11-15 重写** —— 之前只认「单条 `data.code` + `data.p`」，
     *   与后端真实推送结构**完全不匹配** ⇒ **一条都写不进去**
     *   （推送通了，但页面价格不动，只能靠 8 秒 HTTP 轮询）。
     *
     * 后端真实会推 3 种 `actions`（实测）：
     *   ① `klineZfb`      —— 涨跌幅榜，批量数组，价格在 `data[i].latest_kline.p`
     *   ② `globevent`     —— 单标的 K 线，代码 `data.data.s`，价格 `data.data.k.p`
     *   ③ `sendUserMessage` —— 用户定向消息（**不是行情**，交给消息中心）
     *
     * ⇒ 统一交给 `src/api/pushParser.ts` 解析。
     */
    const offPush = api.socket.onSocketPush((m) => {
      /* 用户定向消息 ⇒ 转发给消息中心（由 MessagesScreen 订阅） */
      if (pushParser.isUserMessagePush(m)) {
        emitUserMessage(pushParser.extractUserMessage(m));
        return;
      }

      /* 行情推送 ⇒ 写入价格表 */
      const map = pushParser.parsePushPrices(m);
      if (map) setLivePrices(map);
    });

    /** 连接建立 ⇒ 注册标的推送 */
    const offStatus = api.socket.onSocketStatus((status) => {
      if (status !== 'open' || !alive) return;
      const codes = getBackendStockCodes();
      if (!codes.length) return;
      void api.socket.subscribeQuotePush(codes).catch(() => {});
    });

    api.socket.connectSocket();
    return () => {
      alive = false;
      offPush();
      offStatus();
    };
  }, []);

  /**
   * 清单就绪 / 登录态变化 ⇒ 重新订阅（补上之前漏掉的标的）。
   */
  useEffect(() => {
    if (isAuditMode()) return;
    if (!logged) return;
    const codes = getBackendStockCodes();
    if (!codes.length) return;
    void api.socket.subscribeQuotePush(codes).catch(() => {});
  }, [universeVersion, logged]);

  return <>{children}</>;
}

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
                      <SocketGate>
                        <RootNavigator />
                      </SocketGate>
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
