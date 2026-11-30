import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as ExpoSplashScreen from 'expo-splash-screen';
import { ThemeProvider, useTheme } from './theme/ThemeContext';
import { IconSemanticsProvider } from './icons/IconContext';
import { ToastProvider } from './components/toast';
import { ErrorBoundary } from './components/ErrorBoundary';
import { RootNavigator } from './navigation/RootNavigator';
import { SplashScreen } from './screens/SplashScreen';
import { useSessionBootstrap } from './hooks/useSession';
import { useRemoteTradeTime } from './hooks/useRemoteData';
import { useFetchIndexConfig } from './hooks/useAppConfig';
import {
  setRemoteQuoteFetcher,
  startRemotePolling,
  stopRemotePolling,
  setLiveQuotes,
} from './hooks/useLiveQuotes';
import * as api from './api';
import { fetchQuotesShared } from './api/quoteCache';
import { applyRemoteQuotes } from './api/remoteCache';
import * as pushParser from './api/pushParser';
import { emitUserMessage } from './api/userMessageBus';
import { emitOrderChanged } from './api/orderEventBus';
import {
  subscribeUniverse,
  getUniverseVersion,
} from './data/backendUniverse';
import { useAppStore } from './store/useAppStore';
import { isAuditMode } from './utils/audit';
import { afterFirstFrame, markFirstFrameDone } from './utils/afterFirstFrame';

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
        /**
         * ⭐⭐ **2026-11-18** —— 订单状态变化信号。
         *
         * 后台审核涨停委托后会有**用户定向消息**推过来
         * ⇒ 触发重新拉订单 + 重新拉持仓
         *    （订单变「已成交」；该票才进持仓列表）。
         *
         * ⚠️ 推送只当**信号**，权威数据仍来自
         *    `GET /trade/orders` / `GET /fund/positions`。
         */
        emitOrderChanged();
        return;
      }

      /* 行情推送 ⇒ 写入价格表 */
      /**
       * ⭐⭐ **2026-11-26** —— 改用 `parsePushQuotes()`。
       *
       * ## 为什么
       *
       * 旧解析器取 `data.data.k.p` ⇒ 后端真实结构是
       * `data.data.k.data.price` ⇒ **取到 `undefined`**
       * ⇒ **一条都写不进价格表** ⇒ 推送「通了但价格不动」。
       *
       * ## 为什么要带 `prev`
       *
       * 推送里的 `pre_close`（昨收）**是准的**（实测与真实昨收一致），
       * 而 `/market/quotes` 的 `prev` 对 CN/HK 不可信 ⇒
       * 有了它 `calcChange()` 能走「昨收可信」分支自算**最准的涨跌幅**。
       */
      const map = pushParser.parsePushQuotes(m);
      if (map) setLiveQuotes(map);
    });

    /**
     * ⭐⭐⭐ **2026-11-30 P0 —— 老网关的「全市场行情订阅」已删除**。
     *
     * ## 为什么删（用户反馈「打开 App 超 10 秒就卡死」）
     *
     * 原来这里在连接建立时执行：
     * ```ts
     * const codes = pushCodes();          // ← 20,868 只（CN+HK+US 全量）
     * api.socket.subscribeQuotePush(codes);
     * ```
     *
     * ⚠️ **老后端网关不支持批量帧** ⇒ 每条推送**单独一帧**
     * ⇒ 开盘时每 5 秒 **2441 帧** ⇒ 手机每 5 秒 parse 2441 个 JSON
     * ⇒ `setLiveQuotes()` 每条调一次 `emit()` ⇒ **2441 次全量重渲染 / 5 秒**
     * ⇒ **App 整体卡死**。
     *
     * ⚠️ 上次「按需推送」（`liveDemand.ts`）只改了**新网关**（`marketSocket`）
     *    ⇒ 老网关这两处**漏掉了** ⇒ 卡死照旧。
     *
     * ## 现在的分工
     *
     * | 通道 | 负责 | 订阅量 |
     * |---|---|---|
     * | `api.socket`（老后端） | **账户 / 订单 / 消息** | **0（不再订阅行情）** |
     * | `api.marketSocket`（自建） | **行情推送** | 按需（几十只） |
     *
     * ⇒ 老网关只做「账户类推送」，行情一律走自建网关。
     */
    const offStatus = api.socket.onSocketStatus(() => {
      /** ⚠️ 老网关**不再订阅行情**（见上）⇒ 这里不需要任何动作 */
    });

    /**
     * ⭐ **2026-11-16 P1** —— Socket 连接**推迟到首帧之后**。
     *
     * `connectSocket()` 内部要先做**端口预检**（`fetch` 打一次 2348 端口，
     * 最多 2.5s 超时）⇒ 在弱网下会占用首屏的并发请求名额。
     *
     * Socket 只是「行情加速通道」，HTTP 轮询才是保底 ⇒ 晚几百毫秒无影响。
     */
    const cancel = afterFirstFrame(() => {
      if (!alive) return;
      api.socket.connectSocket();
    }, 100);

    return () => {
      alive = false;
      cancel();
      offPush();
      offStatus();
    };
  }, []);

  /**
   * ⭐⭐ **2026-11-28 —— 自建行情后端的推送 Socket**。
   *
   * ## 为什么单独一个 Socket
   *
   * `api.socket` 连的是**老后端**（`api.oqmpgz.cn:2348`）⇒ 账户/交易/消息推送。
   * 而**行情推送**（价格、五档盘口）现在来自**我们自建的后端**
   * （`data.vbkr.app:2348`）⇒ 必须**单独连**。
   *
   * ## 协议完全兼容
   *
   * 我们的 WS 网关**复刻了老后端的 `globevent` 格式**
   * ⇒ 复用 `pushParser.parsePushQuotes()` ⇒ **解析逻辑一行不改**。
   *
   * ⚠️ 我们的网关**不需要 token**（只推公开行情）⇒ 登录态无关，
   *    连上就能订阅。
   */
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;

    const offPush = api.marketSocket.onMarketPush((m) => {
      if (!alive) return;
      const map = pushParser.parsePushQuotes(m);
      if (map) setLiveQuotes(map);
    });

    const cancel = afterFirstFrame(() => {
      if (!alive) return;
      api.marketSocket.connectMarketSocket();
    }, 150);

    return () => {
      alive = false;
      cancel();
      offPush();
    };
  }, []);

  /**
   * ⭐⭐⭐ **2026-11-30 P0 —— 老网关的「全市场行情订阅」已删除**。
   *
   * ## 为什么删（用户反馈「打开 App 超 10 秒就卡死」）
   *
   * 原来这里（依赖 `universeVersion` / `logged`）执行：
   * ```ts
   * const codes = pushCodes();          // ← 20,868 只（CN+HK+US 全量）
   * api.socket.subscribeQuotePush(codes);
   * ```
   *
   * ⚠️ **老后端网关不支持批量帧** ⇒ 每条推送**单独一帧**
   * ⇒ 开盘时每 5 秒 **2441 帧** ⇒ 手机每 5 秒 parse 2441 个 JSON
   * ⇒ `setLiveQuotes()` 每条调一次 `emit()` ⇒ **2441 次全量重渲染 / 5 秒**
   * ⇒ **App 整体卡死**。
   *
   * ## 现在的分工
   *
   * | 通道 | 负责 | 订阅量 |
   * |---|---|---|
   * | `api.socket`（老后端） | **账户 / 订单 / 消息** | **0（不再订阅行情）** |
   * | `api.marketSocket`（自建） | **行情推送** | 按需（几十只） |
   *
   * ⇒ 老网关只做「账户类推送」，行情一律走自建网关。
   */
  useEffect(() => {
    /* ⚠️ 老网关**不再订阅行情**（见上）⇒ 这里不需要任何动作 */
  }, [universeVersion, logged]);

  return <>{children}</>;
}

/**
 * ⭐⭐⭐ **2026-11-30 P0** —— `pushCodes()`（全市场行情订阅）已**删除**。
 *
 * ## 背景
 *
 * 原来这里返回 **20,868 只**（CN + HK + US 全量）给老后端网关订阅
 * ⇒ 老网关不支持批量帧 ⇒ 开盘时每 5 秒 **2441 帧**单独推送
 * ⇒ **App 整体卡死**（用户反馈「打开 App 超 10 秒就卡住」）。
 *
 * ⇒ 现在行情推送统一走**自建网关**（`marketSocket.ts`），
 *    并且是**按需订阅**（`liveDemand.ts` 自动登记可见标的）。
 * ⇒ 老网关只保留**账户 / 订单 / 消息**推送。
 */

/**
 * ⚠️ **后端接入（2026-11-12）** —— 接入**真实行情轮询**。
 *
 * ## 为什么必须有这一层
 *
 * `useLiveQuotes` 的 `tick()` 原本用 `Math.random()` 造「实时价格」——
 * 用户看到的跳动是**随机数**，不是后端数据。
 *
 * ⇒ 现在由本组件把 `safeQuotes`（`GET /market/quotes`）注入进去，
 *    每 5 秒拉一次真实行情写入价格表；一旦拿到真实价，
 *    本地随机跳动**自动停用**（见 `useLiveQuotes.ts`）。
 *
 * ⭐ **2026-11-16** —— 轮询现在**三个市场并发**（原先只拉 CN ⇒ 港美股永不刷新），
 *    且每次都调 `applyRemoteQuotes()` —— 让**完整字段**（涨跌幅 / 成交额 / 换手率…）
 *    也一起更新，而不只是价格。
 *
 * ⭐⭐ **2026-11-19 P0 性能** —— 两处改动：
 *
 * 1. **走共享缓存（去重）** —— `fetchQuotesShared()`。
 *    改动前这一层、`BackendUniverseGate`、`MarketScreen` 各拉一遍，
 *    首屏并发 **5~6 个** 79KB 慢请求 ⇒ HTTP/1.1 单连接排队
 *    ⇒ 实测 `domContentLoaded` **9722ms**。
 *    现在飞行中的请求被复用 + 短缓存 ⇒ 首屏只发 **1 次**。
 *
 * 2. **轮询间隔 4s → 15s**（`REMOTE_POLL_MS`）。
 *    ⚠️ 当时后端 `/market/quotes` 实测要 **3.7 ~ 28.8 秒**才返回。
 *
 * ⭐⭐⭐ **2026-11-26 —— 轮询间隔 15s → 5s**（用户反馈「行情不刷新」）。
 *
 * | 请求 | 2026-11-19 实测 | 2026-11-26 实测 |
 * |---|---|---|
 * | `/market/quotes`（全量 300 条） | 3.7 ~ 28.8 秒 | **174 ~ 280ms** |
 * | `/market/quotes?market=CN` | 慢 | **172 ~ 415ms** |
 * | `/market/quotes?codes=<12 指数>` | 91 ~ 133ms | **94 ~ 133ms** |
 * | **3 市场并发** | 排队严重 | **396 ~ 642ms** |
 *
 * ⇒ **后端已优化**，15 秒的前提（防止请求堆叠）不再成立
 * ⇒ 改回 5 秒 ⇒ 用户能看到「几秒一次」的价格跳动
 * ⇒ 同时把 `quoteCache` 的 TTL 从 12s 降到 3s（否则一半轮次命中缓存）
 *
 * ⚠️ **指数另有一套轮询**（`useRemoteIndices`，5 秒）——
 *    指数走 `/market/indices`，**不在** `/market/quotes` 的返回里。
 */
function LiveQuotesGate({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    if (isAuditMode()) return;
    /**
     * ⭐⭐⭐ **2026-11-30 P0** —— **轮询只拉「可见标的」**。
     *
     * ## 症状
     * 每 5 秒拉**整个市场**（实测 gzip 后 **138 KB**，耗时 **18.5 秒**）
     * ⇒ 5 秒发一次、每次 18 秒 ⇒ **请求无限堆积** ⇒ 国际链路满载
     * ⇒ **打开 App 10 秒后卡死**。
     *
     * ## 现在的做法
     * `codes` 传「已登记实时价需求的那几十只」⇒ 响应 **< 1 KB**。
     *
     * ⚠️ `codes` 为空（首屏还没 mount 任何组件）⇒ 退回「拉该市场全量」
     *    （一次而已，不是常态）。
     */
    setRemoteQuoteFetcher(async (mkt, codes) => {
      /** ⚠️ 走共享缓存 ⇒ 与页面级请求**复用同一个飞行中请求** */
      const list = await fetchQuotesShared(mkt, codes);
      /**
       * ⭐ **一并写入完整行情**（2026-11-16）。
       *
       * 只写 `prices` 的话，涨跌幅 / 成交额 / 换手率等字段永远停在启动那一帧。
       */
      applyRemoteQuotes(list);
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
 *
 * ⭐⭐ **2026-11-19 P0 性能** —— **启动预热整个取消**，改为**按需懒加载**。
 *
 * ## 问题
 *
 * 启动时拉全量实测 **8~13 秒 / 每个市场**（CN 3.7~14.9s、HK 7.6~28.8s、
 * US 8.4~23.7s），而且**无参只返回 CN 的 200 条**
 * （实测 `/market/quotes` 无参 → `byMkt={"CN":200}`）⇒
 * 既慢又**根本没拿到 HK/US 的标的** ⇒ 预热目的完全没达到。
 *
 * 启动就发 3 个必然超时的请求 ⇒ 抢占 HTTP/1.1 单连接 ⇒
 * 首屏的快请求（指数 / 榜单 / 财报）**全部被拖慢**。
 *
 * ## 现在的做法
 *
 * **完全不在启动时预热** —— 改为由**真正需要清单的页面**按需拉取：
 *  - `useBackendCodes(mkt)` → 拉该市场
 *  - `useBackendStockCodes(mkt)` → 拉该市场
 *
 * ⇒ 用户没进列表页 ⇒ 一个请求都不发；
 *    进了列表页 ⇒ 那时再拉，且**只有那一个市场**。
 *
 * ⚠️ 走**共享缓存**（`fetchQuotesShared`）⇒ 与轮询 / 页面级请求复用同一飞行中请求。
 */
function BackendUniverseGate({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    /**
     * ⚠️ **2026-11-19 P0** —— 启动预热**已移除**。
     *
     * 原因：① 三个市场全量拉 = 8~28 秒的必然超时请求；
     *      ② 无参只回 CN 的 200 条 ⇒ 本来也拿不全。
     * ⇒ 改为由 `useBackendCodes` / `useBackendStockCodes` **按需懒加载**。
     *
     * 这里保留一个**最轻量**的调用：只拉 **CN** 一个市场
     * （市场页默认 Tab 是 A股，且指数/热门榜已在页面级单独拉过）。
     * ⇒ 清单有了基础数据，港美股等用户切 Tab 时再拉。
     */
    const cancel = afterFirstFrame(() => {
      void fetchQuotesShared('CN').then((list) => {
        if (!alive) return;
        applyRemoteQuotes(list ?? []);
      });
    }, 120);
    return () => {
      alive = false;
      cancel();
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

/**
 * ⭐⭐ **2026-11-18** —— **交易时段预热**（`GET /config/trade-time`）。
 *
 * ## 为什么需要
 *
 * 之前 `src/utils/marketSession.ts` 的交易时段 + 节假日**全是前端写死的**
 * （含 2026/2027 节假日表）⇒ 调休 / 临时休市必然算错，跨年后直接失效。
 *
 * ⇒ 现在启动时拉一次后端时段，写入 `src/api/tradeTimeCache.ts`，
 *    全站 `getMarketSession()` / `marketStatusText()` 自动改用后端口径。
 *
 * ⚠️ **不阻塞首屏**（后台拉取，拉到就生效）；
 * ⚠️ **失败静默降级**（继续用前端写死的兜底时段）。
 */
function TradeTimeGate({ children }: { children: React.ReactNode }) {
  useRemoteTradeTime();
  return <>{children}</>;
}

/**
 * ⭐⭐ **2026-11-24** —— **站点配置预热**（`GET /index/config`）。
 *
 * ## 为什么需要
 *
 * 客服链接（`kfserver`）之前**写死**在 `src/utils/customerService.ts`
 * ⇒ 换客服域名必须**重新打包 App**才能生效。
 *
 * ⇒ 现在改成**从后台取** ⇒ 后台改一下，App **下次启动自动生效**。
 *
 * ## 做法
 *
 * 启动时后台拉一次（**不阻塞首屏**），结果写进 `src/api/appConfig.ts` 的模块级缓存
 * ⇒ 全站 `useCustomerServiceUrl()` 订阅到版本号后自动重渲染。
 *
 * ⚠️ **失败静默降级** —— 拉不到就用前端兜底链接（客服页仍可用）。
 */
function AppConfigGate({ children }: { children: React.ReactNode }) {
  useFetchIndexConfig();
  return <>{children}</>;
}

/**
 * ⚠️ **Android 冷启动白屏修复（2026-11-16）**
 *
 * `index.ts` 已在全局作用域调用 `SplashScreen.preventAutoHideAsync()`，
 * 让**原生启动屏一直撑着**直到我们主动隐藏。
 *
 * 这里在 **JS 首帧真正画出来之后**才调 `hide()` ⇒
 * - 原生启动屏（`go.png`）覆盖住「Hermes 加载 + JS 执行」那一秒空白；
 * - 撤掉原生启动屏的瞬间，RN 的启动页画面已经在屏幕上 ⇒ **无缝衔接，不闪白**。
 *
 * ⚠️ 为什么等 **两帧** `requestAnimationFrame`：
 *   第一帧表示 JS 侧已经产出了视图树，第二帧表示这一批视图已经提交给
 *   原生渲染管线 ⇒ 此时撤掉原生启动屏，屏幕上必然已有内容，不会露出空窗。
 *
 * ⚠️ 为什么不用 `InteractionManager`：
 *   RN **0.88 已把它从核心移除**（访问会直接抛错：
 *   "InteractionManager has been removed from react-native core"）。
 */
function NativeSplashGate({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    let done = false;
    let raf1 = 0;
    let raf2 = 0;

    const hide = () => {
      if (done) return;
      done = true;
      // `hide()` 在 Web / Expo Go 下是 no-op，天然安全。
      ExpoSplashScreen.hide();
    };

    // ⚠️ 兜底：万一动画帧回调没来，最多 1.2 秒后强制隐藏，
    //    避免启动屏卡住导致「永远进不去 APP」。
    const timer = setTimeout(hide, 1200);

    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        clearTimeout(timer);
        hide();
      });
    });

    return () => {
      clearTimeout(timer);
      if (raf1) cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, []);

  return <>{children}</>;
}

export default function App() {
  const [booted, setBooted] = useState(false);

  /**
   * ⭐ **2026-11-16 P1** —— 主界面挂载后**标记首帧已过**。
   *
   * `afterFirstFrame()` 里的 rAF 双帧等待只是兜底；
   * 这里在主界面真正渲染出来时直接标记 ⇒ 后续的「推迟请求」立刻可以执行。
   */
  useEffect(() => {
    if (!booted) return;
    markFirstFrameDone();
  }, [booted]);

  if (!booted) {
    return (
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SafeAreaProvider>
          <ThemeProvider>
            <IconSemanticsProvider>
              <StatusBar style="light" />
              {/**
               * ⚠️ 原生启动屏（go.png）一直压着，直到 `NativeSplashGate`
               *   确认 JS 首帧已渲染 ⇒ 冷启动那 1 秒不再白屏。
               */}
              <NativeSplashGate>
                <SplashScreen onFinish={() => setBooted(true)} />
              </NativeSplashGate>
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
                        {/**
                         * ⭐⭐ **2026-11-18** —— 交易时段（`GET /config/trade-time`）。
                         *
                         * 放在最内层：后台拉取，不阻塞首屏。
                         */}
                        <TradeTimeGate>
                          {/**
                           * ⭐⭐ **2026-11-24** —— 站点配置（`GET /index/config`）。
                           *
                           * 客服链接从后台取 ⇒ 换客服域名不用重新打包。
                           * 放在最内层：后台拉取，不阻塞首屏。
                           */}
                          <AppConfigGate>
                            <RootNavigator />
                          </AppConfigGate>
                        </TradeTimeGate>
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
