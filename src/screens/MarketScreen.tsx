/**
 * 市场页 —— 1:1 对应原型 `index.html` 的 `renderMarket()`
 *
 * 原型结构（按市场 Tab 分支）：
 *   A股 : head(CN) → distHtml(CN) → 行业板块(.ind) → rankList('热门A股')
 *   港股: head(HK, ['HSI','HSIF','HSTECH','HSCEI']) → 港股IPO卡 → distHtml(HK)
 *         → rankList('热门港股', 6只) → earnHtml(财报日历)
 *   美股: head(US) → distHtml(US) → earnHtml(财报日历) → rankList('热门美股')
 *
 * head = `.sec-h`(市场名 + 交易状态) + `.icards`(指数卡) + `.grid`(功能宫格 4列)
 *
 * 动效：
 *   .icard:active  translateY(1px) scale(.98)   → ScalePressable(scale .98, translateY 1)
 *   .gi:active    scale(.94)                  → ScalePressable(scale .94)
 *   .srow:active  translateY(1px) scale(.98)   → ScalePressable(scale .98, translateY 1)
 *   .icard .p.flash  fl .6s                    → useFlash
 *   .tk-in        tk 36s linear infinite       → useMarquee
 *   .bar i        height .6s                   → useBarHeight
 */
import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  RefreshControl,
  PanResponder,
  Platform,
  ActivityIndicator,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { cardShadowCss } from '../theme/shadows';
import { Header, Block, SectionHeader, TabBar, HeaderIcon, MailButton, MoreButton } from '../components/ui';
import { ScalePressable } from '../components/press';
import { IndexCard, StockRow, Ticker, DistributionChart, SectorRow, GridIcon } from '../components/market';
import { ThinHScrollBar } from '../components/scrollbar';
import { GradientText } from '../components/hero';
import { useAppStore } from '../store/useAppStore';
import { useMarketClock, setFocusMarket } from '../hooks/useLiveQuotes';
import { ALL_QUOTES } from '../data/quotes';
import { marketStatusText, marketClockText, useTradeTimeVersion } from '../utils/marketSession';
import { calcChange } from '../utils/format';
import { useRemoteWatchlist, useRemoteMarket, useRemoteIndices } from '../hooks/useRemoteData';
import { useAccountGuard } from '../hooks/useAccountGuard';
import { useWatchToggle } from '../hooks/useWatchToggle';
import { useTabVisible } from '../navigation/tabVisibility';
import { isAuditMode } from '../utils/audit';
import * as api from '../api';
import { isIndexCode } from '../api/codeAdapter';
import { applyRemoteQuotes } from '../api/remoteCache';
import type { ApiEarnings, ApiDistributionItem, ApiRankItem } from '../api/types';
import {
  Palette,
  Search,
  新股IPO,
  资金流向,
  资金转换,
  在线客服,
  战略配售,
  大宗交易,
  融资融券,
  盘前盘后榜,
  我的新股,
} from '../icons/generated';
import { FEATURE_ROUTES } from '../navigation/featureRoutes';
import { ACCOUNT_REQUIRED_FEATURES, LOGIN_REQUIRED_FEATURES } from '../navigation/featureGuards';
import type { RootStackParamList } from '../navigation/routes';
import type { MarketKey, Quote } from '../types/market';
import { TABBAR_CONTENT_PADDING } from '../navigation/RootNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const MARKET_TABS = ['A股', '港股', '美股'];

const LABEL_TO_MKT: Record<string, MarketKey> = {
  A股: 'CN',
  港股: 'HK',
  美股: 'US',
};

/**
 * 原型 `MK_NAME`
 *
 * ⚠️ 用户需求 6：港股卡片叫「**港股**」（不是「香港」），美股卡片叫「**美股**」（不是「美国」）。
 */
const MK_NAME: Record<MarketKey, string> = { CN: 'A股', HK: '港股', US: '美股' };

/**
 * ⭐⭐⭐ **2026-12-02 P0** —— **涨跌分布轮询间隔**（毫秒）。
 *
 * ## 为什么是 5 秒
 *
 * - 涨跌分布是**分钟级指标**（11 档区间计数）⇒ 5 秒足够「看起来在动」；
 * - 服务端有 **3 秒短缓存** ⇒ 5 秒轮询时缓存命中率 ≈ 3/5 ⇒ 计算量降到 1/5；
 * - 实测 100 客户端 5 秒轮询 ⇒ `md-api` CPU **0.99%**（基线 1.66%）⇒ **无压力**。
 *
 * ⚠️ **只在页面可见时轮询**（`useTabVisible`）⇒ 5 个 Tab 不叠加。
 */
const DIST_POLL_MS = 5000;

/**
 * 港股 IPO 信息卡统计 —— 原型 `20261102.html` `renderMarket()` 港股分支：
 *   `<div class="kv"><div>可申购<b class="num">0</b></div><div>公布中签<b class="num">2</b></div>`
 *   `<div>可暗盘<b class="num">0</b></div><div>今日上市<b class="num">0</b></div></div>`
 *
 * ⚠️ 第 1 项是「可**申**购」，不是「可认购」。
 *
 * ⚠️ **2026-11-12：值改为后端 `/ipo/list` 的 `stats`**（原来写死 `0/2/0/0`）。
 *    后端 `stats` 键为 `可认购 / 待上市 / 已上市`，与原型四项**不是一一对应**：
 *      可申购 ← 可认购
 *      公布中签 ← 后端未提供 ⇒ `--`
 *      可暗盘   ← 后端未提供 ⇒ `--`
 *      今日上市 ← 后端未提供 ⇒ `--`（`已上市` 是累计值，口径不同，不挪用）
 */
const IPO_STAT_LABELS = ['可申购', '公布中签', '可暗盘', '今日上市'] as const;

/**
 * 各市场功能宫格 —— 严格对齐 `20261102.html`（新原型）的静态快照：
 *   A股 → 新股IPO 我的新股 战略配售 大宗交易 │ 融资融券 资金流向 资金转换 在线客服（4 列 2 行）
 *   港股 → 新股IPO 资金转换 资金流向 在线客服
 *   美股 → 盘前盘后榜 资金流向 资金转换 在线客服
 *
 * 宫格为 `.grid{display:grid;grid-template-columns:repeat(4,1fr)}`，即每行 4 项。
 */
const GRIDS: Record<MarketKey, { label: string; icon: React.ComponentType<any> }[]> = {
  CN: [
    { label: '新股IPO', icon: 新股IPO },
    { label: '我的新股', icon: 我的新股 },
    { label: '战略配售', icon: 战略配售 },
    { label: '大宗交易', icon: 大宗交易 },
    { label: '融资融券', icon: 融资融券 },
    { label: '资金流向', icon: 资金流向 },
    { label: '资金转换', icon: 资金转换 },
    { label: '在线客服', icon: 在线客服 },
  ],
  HK: [
    { label: '新股IPO', icon: 新股IPO },
    { label: '资金转换', icon: 资金转换 },
    { label: '资金流向', icon: 资金流向 },
    { label: '在线客服', icon: 在线客服 },
  ],
  US: [
    { label: '盘前盘后榜', icon: 盘前盘后榜 },
    { label: '资金流向', icon: 资金流向 },
    { label: '资金转换', icon: 资金转换 },
    { label: '在线客服', icon: 在线客服 },
  ],
};

export function MarketScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { width: winW } = useWindowDimensions();
  const { colors, fontScale, cycleTheme, headerFg } = useTheme();
  const [tab, setTab] = useState('A股');
  const [refreshing, setRefreshing] = useState(false);

  /**
   * 交易状态时钟（原型 `data-clock`，每秒跳动）。
   *
   * ⚠️ **2026-11-19** —— 这里**只用它来触发每秒重渲染**，
   *    不再用它的时间值（时间值改由 `marketClockText()` 按**市场时区**给出）。
   */
  useMarketClock();

  const watchlist = useAppStore((s) => s.watchlist);
  /**
   * ⭐ **纯本地自选**（2026-11-16）—— 后端确认「自选不需要接口」。
   */
  const toggleWatch = useWatchToggle();

  /** 受限功能守卫（对应原型 `needAcct()`） */
  const guardAccount = useAccountGuard('account');
  const guardLogin = useAccountGuard('login');

  const mkt = LABEL_TO_MKT[tab];

  /**
   * ⭐⭐⭐ **2026-11-29 P0 性能** —— **切换市场时同步「行情轮询焦点」**。
   *
   * 全局轮询现在**只拉当前可见市场**（见 `useLiveQuotes.ts` 的 `focusMarket`）
   * ⇒ 切到港股 Tab 时必须把焦点切过去，否则港股价格**永远不刷新**。
   */
  useEffect(() => {
    if (mkt) setFocusMarket(mkt);
  }, [mkt]);

  /**
   * ⚠️ **2026-11-14** —— 自选列表同步（`GET /user/watchlist`）。
   *
   * 用户在「热门列表」加自选后需要立即反应（按钮从「+」变「✓」）。
   * 这里拉一次后端自选列表来验证本地状态。
   */
  useRemoteWatchlist();

  /**
   * ⚠️ **后端行情接入** —— 拉取当前市场的真实行情。
   *
   * 数据写入静态行情表（`src/api/remoteCache.ts`），
   * 页面里原有的 `QUOTES[code]` / `findQuote(code)` **零改动**即拿到真实数据。
   *
   * ⭐⭐ **2026-11-19 P0 性能** —— **首屏不再拉 200 条全量**。
   *
   * ## 问题（实测）
   *
   * `GET /market/quotes?market=CN`（200 条）实测 **3.7 ~ 14.9 秒**，
   * HK 更慢（最慢 **28.8 秒**）⇒ 常被 15 秒前端超时掐断
   * ⇒ `safeQuotes` catch 掉返回空数组 ⇒ **热门榜空白**。
   *
   * ## 现在的做法
   *
   * 首屏只要两样东西，**都能快速拿到**：
   *  1. **指数**（指数卡 + 跑马灯）→ `GET /market/indices`（实测 197ms）
   *  2. **热门榜前 10** → 先用 `GET /market/rank?type=gain` 拿代码
   *     （实测 CN 372ms / HK 157ms），再用 `codes` **精确拉取**这 10 只
   *     （实测 4 条 91ms / 6 条 133ms）
   *
   * ⇒ 首屏行情请求从「一个 4~28 秒的大包」变成「两个 100~400ms 的小包」。
   *
   * ⚠️ 注意这里**不传 market** —— 指数横跨三个市场，
   *   后端 `?market=CN&codes=<含HK/US指数>` 会被市场过滤掉一部分
   *   （实测 `/market/quotes?market=CN` 只返回 CN 的 200 条）。
   *
   * ⭐⭐⭐ **2026-11-26** —— **指数改由 `useRemoteIndices()` 单独负责**
   *    （5 秒轮询 `/market/indices`），这里**不再重复拉指数**。
   *    原因：两个来源写同一张表 ⇒ 快照时点不同 ⇒ 指数数值来回跳。
   */
  /**
   * ⚠️ **2026-11-26 移除指数的第二个数据源** —— 指数只由
   *    `useRemoteIndices()`（5 秒轮询 `/market/indices`）提供。
   *
   * ## 为什么删掉
   *
   * 原来这里用 `useRemoteMarket(undefined, INDEX_QUOTE_CODES)` 单独拉一份指数，
   * 加上 `useRemoteIndices()` ⇒ **两个来源写同一张行情表**。
   *
   * ⚠️ 实测（浏览器 performance API）两个来源的**快照时点不同**
   *    （`/market/indices` 与 `/market/quotes?codes=` 分别在轮询周期的
   *    0ms 和 5ms 发起，返回的后端快照也就可能不同）⇒
   *    页面上的指数会在**两个值之间来回跳**（实测「深证成指」在
   *    10042.12 与 10043.50 之间反复切换）。
   *
   * ⇒ 指数**只保留一个来源**（`/market/indices`，权威且更轻：1.3 KB）。
   *
   * ⚠️ 下面的 `refreshQuotes` 仍保留 —— 它负责**下拉刷新**时强制刷新
   *    全量行情（个股），与指数不冲突（指数有自己的轮询）。
   */
  const { refresh: refreshQuotes } = useRemoteMarket(undefined, undefined);

  /**
   * 行情状态说明（对应原型 `mktStatus`）。
   *
   * ⚠️ **2026-11-13**：原型是写死的「交易中 <clock>」，
   *   ⇒ 收盘后仍显示「交易中」（用户反馈的 bug）。
   *   ⇒ 改为按真实交易时段判断（见 `src/utils/marketSession.ts`）。
   *
   * ⭐⭐ **2026-11-18** —— 时段来自**后端** `GET /config/trade-time`
   *   ⇒ 订阅版本号，后端到位后文案自动更新。
   */
  useTradeTimeVersion();
  /**
   * ⭐⭐ **2026-11-19** —— 时钟改用**各市场自己的时区**（后端 `markets[mkt].tz`）。
   *
   * 之前用**设备本地时间**（`useMarketClock`）⇒ 海外设备 / 设备时钟被改时，
   * 「交易中」后面的时钟与状态判定（用后端 `serverTime`）**对不上**。
   */
  const MKT_STATUS: Record<MarketKey, string> = {
    CN: marketStatusText('CN', marketClockText('CN')),
    HK: marketStatusText('HK', marketClockText('HK')),
    US: marketStatusText('US', marketClockText('US')),
  };

  /**
   * ⚠️⚠️ **2026-11-29 用户要求** —— **休市日提示已从所有市场移除**。
   *
   * 原来这里调 `useMarketHolidayNotice(mkt)` 拿「今日 X 股休市 · 展示的是…收盘快照」
   * 的横幅数据 ⇒ 现在**不再调用**（横幅组件也已删除）。
   *
   * ⚠️ 连带收益：该 Hook 会订阅 `GET /config/trade-time`
   *   ⇒ 少一个请求 / 少一次轮询 ⇒ **首屏更快**。
   */

  /**
   * ⚠️ **后端指数清单** —— `GET /market/indices`。
   *
   * 后端实测返回 12 个指数：
   *   CN: SH / SZ / CYB / KC50 / 000300
   *   HK: HSI / HSTECH / HSCEI / HSI2611
   *   US: YM / IXIC / SPX
   *
   * ⇒ 指数卡与跑马灯**都以后端清单为准**，
   *   不再用 `MK_IDX` / `TICKER_CODES` 写死的原型列表
   *   （原型列表缺 `000300` / `HSI2611` / `YM`，与后端不一致）。
   *
   * ⚠️ **2026-11-12：纯后端** —— 后端不可用时展示空列表，
   *    不再回退静态指数清单（否则会显示后端根本没有的指数 + 静态假价）。
   */
  const { list: backendIdx } = useRemoteIndices();

  /** 后端指数按市场分组（后端有值时优先） */
  const backendIdxByMkt = useMemo(() => {
    const g: Record<MarketKey, string[]> = { CN: [], HK: [], US: [] };
    backendIdx.forEach((i) => {
      if (i.mkt && g[i.mkt]) g[i.mkt].push(i.code);
    });
    return g;
  }, [backendIdx]);

  /**
   * 跑马灯指数 —— **纯后端**。
   *
   * ⚠️ **2026-11-12：静态 `TICKER_CODES` 已删除** ——
   *    指数清单只来自 `GET /market/indices`，顺序按后端返回顺序。
   */
  const tickerCodes = useMemo(() => {
    const backend = [
      ...backendIdxByMkt.CN,
      ...backendIdxByMkt.HK,
      ...backendIdxByMkt.US,
    ];
    return backend;
  }, [backendIdxByMkt]);

  /** 指数卡列表（按市场分支）—— **纯后端** */
  const idxCodes = useMemo(() => backendIdxByMkt[mkt], [backendIdxByMkt, mkt]);

  /**
   * ⚠️ **后端接入** —— 市场涨跌分布（`GET /market/distribution?market=`）。
   *
   * ⚠️ **2026-11-16 后端结构变更** —— `items[]` 现在是
   *   `{key, label, min, max, count}`（实测 11 档：
   *   涨停 / >=7 / 5~7 / 3~5 / 0~3 / 平盘 / -3~0 / -5~-3 / -7~-5 / <=-7 / 跌停）。
   *   顶层还有 `sampled`（样本数）与 `limitUpDown`。
   *
   * ⚠️ 审计模式跳过远端，避免污染静态基线。
   *
   * ⭐⭐⭐ **2026-12-02 P0 —— **5 秒轮询**（实时刷新涨跌分布）。
   *
   * ## 为什么需要轮询
   *
   * 原来**只在切市场时拉一次** ⇒ 涨跌分布是「进入页面那一刻的快照」
   * ⇒ 开盘期间数字**一直不变** ⇒ 用户看到的是**几十分钟前的**分布。
   *
   * ## 压力评估（2026-12-02 实测，服务器 8 核）
   *
   * | 场景 | `md-api` CPU | 结论 |
   * |---|---|---|
   * | 基线（无人拉） | **1.66%** | — |
   * | 20 并发 × 5 轮（≈ 100 客户端 5 秒轮询） | **0.99%** | ✅ **无压力** |
   *
   * ⚠️ 原因：`/market/distribution` **只读 Redis 缓存**
   *    （`md:snap:{mkt}`，采集器已写好的热数据），
   *    **不碰上游数据源（TickFlow）** ⇒ 请求再多也不会打爆数据源。
   *
   * ⚠️ 单次响应 160ms 是**纯 CPU**（HGETALL 1.65MB + 解析 5587 条 JSON）
   *    ⇒ 已加**服务端 3 秒短缓存**（`market-backend/api/main.py` 的 `_DIST_CACHE`）
   *    ⇒ 客户端 5 秒轮询 ⇒ 缓存命中率 ≈ 3/5 ⇒ 实际计算量降到 1/5。
   */
  const [remoteDist, setRemoteDist] = useState<ApiDistributionItem[]>([]);
  /**
   * ⚠️ **不可见时不轮询** —— 一级 Tab 页**常驻挂载**（`display:none` 隐藏）
   * ⇒ 5 个页面同时挂载 ⇒ 定时器一起跑 ⇒ 后端压力 ×5。
   */
  const tabVisible = useTabVisible();
  useEffect(() => {
    if (isAuditMode()) return;
    /**
     * ⚠️ 不可见 ⇒ 不拉（切回来时会重新拉一次）。
     */
    if (!tabVisible) return undefined;

    let alive = true;
    const pull = () => {
      api.market.fetchDistribution(mkt).then(
        (r) => {
          if (alive) setRemoteDist(r?.items ?? []);
        },
        () => {},
      );
    };
    /** 立即拉一次 */
    pull();
    /** ⭐ 每 5 秒拉一次 */
    const timer = setInterval(pull, DIST_POLL_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [mkt, tabVisible]);

  /**
   * ⚠️ **纯后端数据**（2026-11-12）—— 不再回退静态 `DISTRIBUTION[mkt]`。
   * 后端 `/market/distribution` 实测返回 11 档真实分布。
   */
  const distItems = remoteDist;

  /**
   * ⚠️ **IPO 统计 —— 后端真实数据**（2026-11-12）。
   *
   * 之前是写死的常量 `[{可申购:0},{公布中签:2},{可暗盘:0},{今日上市:0}]`。
   * ⇒ 现在从 `GET /ipo/list` 的 `stats` 取「可认购」；
   *    后端没提供的三项（公布中签 / 可暗盘 / 今日上市）显示 `--`。
   */
  const [ipoStats, setIpoStats] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    /**
     * ⭐⭐⭐ **2026-11-28 P0 修复 —— 「市场页显示 3，点进新股页显示 0」**。
     *
     * ## 根因（后端缺陷）
     *
     * `GET /ipo/list` **带 Authorization 头 ⇒ HTTP 500**（13~34 秒）：
     * 后端 `Service::ipoList()` 顺带查 `myIpo()`，
     * 而 `part_ipo_order` 表**没有 `price` 列** ⇒
     * `SQLSTATE[42S22]: Unknown column 'price' in 'field list'`。
     *
     * ## 修法
     *
     * `fetchIpoList()` 已改成 **`auth: false`**（新股列表是公共数据）
     * ⇒ 不带 token ⇒ 后端不查 `myIpo()` ⇒ **200 正常**。
     * ⇒ 与新股页拿的是**同一份数据** ⇒ 数字必然一致。
     */
    api.content.fetchIpoList().then(
      (r) => {
        if (alive) setIpoStats(r?.stats ?? null);
      },
      () => {
        if (alive) setIpoStats(null);
      },
    );
    return () => {
      alive = false;
    };
  }, []);

  /** 四项统计（值来自后端；缺失 ⇒ `--`） */
  const IPO_STATS = useMemo(
    () =>
      IPO_STAT_LABELS.map((label) => {
        if (!ipoStats) return { label, value: '--' };
        if (label === '可申购') {
          const v = ipoStats['可认购'];
          return { label, value: typeof v === 'number' ? String(v) : '--' };
        }
        /** 后端未提供这三项 ⇒ 诚实显示 `--` */
        return { label, value: '--' };
      }),
    [ipoStats],
  );

  /**
   * ⚠️ **后端接入** —— 行业板块（`GET /market/sectors`）。
   *
   * 后端实测返回 11 个真实板块（白酒 / 新能源 / 汽车 …）。
   */
  const [remoteSectors, setRemoteSectors] = useState<
    { name: string; change: number; leader: string }[]
  >([]);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.market.fetchSectors().then(
      (r) => {
        if (alive) setRemoteSectors(r ?? []);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, []);

  /**
   * ⚠️ **后端接入（2026-11-12）** —— 财报预告（`GET /news/earnings-calendar`）。
   *
   * 市场页底部的「财报日历」小卡之前用静态 `EARNINGS_LIST`（假数据），
   * 现在一律用后端返回（实测 6 条真实财报）。
   *
   * ⚠️⚠️ **2026-11-29** —— **按当前市场 Tab 分别拉取**：
   *   - 美股 Tab ⇒ `?market=US`
   *   - 港股 Tab ⇒ `?market=HK`
   *
   * ## 为什么必须分开拉
   *
   * 之前**不管哪个 Tab 都拉同一份数据** ⇒ 切到「港股」Tab 时，
   * 「财报日历」区块显示的却是**美股**财报（串台）。
   * 而现在后端**真的同时支持 US / HK** ⇒ 必须按 Tab 传 `market`。
   */
  const [remoteEarnings, setRemoteEarnings] = useState<ApiEarnings[]>([]);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    // ⚠️ 只有 HK / US 两个 Tab 有「财报日历」区块
    if (mkt !== 'HK' && mkt !== 'US') return;
    api.content.fetchEarningsCalendar(mkt).then(
      (r) => {
        if (alive) setRemoteEarnings(r ?? []);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [mkt]);

  /**
   * ⚠️ **纯后端数据**（2026-11-12）—— 不再回退静态 `SECTOR_DEFS`。
   * 后端 `/market/sectors` 实测返回 11 个真实板块。
   */
  const sectorItems = remoteSectors;

  /**
   * ⚠️ **2026-11-13** —— 取「领涨股」的真实涨跌幅。
   *
   * 后端 `/market/sectors` 只返回 `{ name, change, leader }`，
   * **没有领涨股的涨跌幅** ⇒ 之前前端写死 `leaderChange={20}`（假数据）。
   *
   * ⇒ 现在从**后端行情表**（`/market/quotes` 覆盖后的 `QUOTES`）里查该股的涨跌，
   *   用 `calcChange()` 换算成**百分比**。
   *
   * ⚠️ 后端 `leader` 给的是**中文名**（如「英伟达」「贵州茅台」），
   *   而行情表按**代码**索引 ⇒ 先按名字反查代码。
   *
   * ⚠️ **口径提醒（2026-11-14 实测）**：`/market/quotes` 的 `change`
   *   在 CN/HK 是**涨跌幅 %**、US 不可用 ⇒ 一律经 `calcChange()` 换算，
   *   不要直接当百分比用。
   */
  const sectorLeaderPct = useCallback(
    (leaderName: string): number => {
      if (!leaderName) return 0;
      /** 按中文名反查代码（`ALL_QUOTES` 的 `name` 字段） */
      const hit = Object.values(ALL_QUOTES).find((x) => x?.name === leaderName);
      if (!hit) return 0;
      return calcChange(hit.p, hit.prev, hit.change).pct;
    },
    [],
  );

  /**
   * 港股 IPO 卡的文字色 —— 原型 `.ipo .kv div{ color:#333 }`，
   * 暗夜主题 `20261102.html` L32622：
   *   `#app[data-theme=dark] :is(..., .ipo .kv div, ...){ color:#C9D6EA }`
   *
   * ⚠️ **不是** `colors.t1`（浅色 #222 / 暗色 #E6EEFA）——
   *    原型浅色主题是 `#333`，暗色是 `#C9D6EA`（比 `--t1` 更暗一档）。
   */
  const ipoKvColor = colors.isDark ? '#C9D6EA' : '#333333';

  /**
   * 指数卡宽度 —— 对应原型 `.icard { width: calc((100% - 16px)/3) }`
   *
   * 原型实测（`20261102.html`，手机宽度 390）：
   *   `.blk` 宽 374（含 1px 边框）→ 内容宽 372
   *   `.icards` clientWidth 372（`padding:0 8px 10px`，`box-sizing:border-box`）
   *   `.icard` 实测宽 113.3 ≈ `(372 - 8×2 - 8×2) / 3` = 113.3
   *
   * RN 端 `.icards` 是横向 ScrollView，contentContainer 用 `paddingHorizontal:8`，
   * 可视宽度 = 屏幕宽 - Block 左右外边距(8×2) - Block 边框(1×2) = 390 - 16 - 2 = 372，
   * 与原型一致；故同样按 `(372 - 16 - 16) / 3` 计算。
   */
  const cardW = Math.floor((winW - 16 - 2 - 16 - 16) / 3);

  /**
   * 指数卡横向滚动条（原型 `.icards` 未被隐藏滚动条 → 保留 4px 细条）
   * - `idxViewportW`：`.icards` 可视宽度（= 屏幕宽 - 16 - 2）
   * - `idxContentW`：内容总宽 = 左右内边距 16 + n×cardW + (n-1)×8
   */
  const idxViewportW = winW - 16 - 2;
  const idxContentW = useMemo(
    () => 16 + idxCodes.length * cardW + Math.max(0, idxCodes.length - 1) * 8,
    [idxCodes.length, cardW],
  );
  /**
   * 初始横向偏移 = 8px
   *
   * 原型 `.icards` 实测初始 `scrollLeft = 8`：Chrome 的 `scroll-snap-type:x mandatory`
   * 会把第 1 张卡的**左边缘**吸附到容器左边缘，等效于抵消掉 `padding-left:8px`。
   * 结果：第 1 张卡与容器左边缘齐平，第 4 张卡露出约 16px。
   *
   * RN 的 `contentOffset` 同样需要 8 才能得到一致的初始构图。
   */
  const IDX_INIT_OFFSET = 8;
  const [idxScrollX, setIdxScrollX] = useState(IDX_INIT_OFFSET);
  /** 当前偏移的 ref（供拖拽计算起点，避免闭包过期） */
  const idxScrollXRef = useRef(IDX_INIT_OFFSET);
  const idxScrollRef = useRef<React.ElementRef<typeof ScrollView>>(null);
  const onIdxScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const x = e.nativeEvent.contentOffset.x;
      idxScrollXRef.current = x;
      setIdxScrollX(x);
    },
    [],
  );

  /**
   * 拖动滚动条滑块 → 驱动指数条滚动（原型 Chrome 原生滚动条支持拖拽滑块）。
   */
  const onIdxBarDrag = useCallback(
    (x: number) => {
      idxScrollXRef.current = x;
      idxScrollRef.current?.scrollTo({ x, y: 0, animated: false });
      setIdxScrollX(x);
    },
    [],
  );

  /**
   * 点击滚动条两端箭头 → 翻一屏（对应原生滚动条的 button 行为）。
   */
  const onIdxBarStep = useCallback(
    (delta: number) => {
      const max = Math.max(0, idxContentW - idxViewportW);
      const next = Math.max(0, Math.min(max, idxScrollXRef.current + delta));
      idxScrollXRef.current = next;
      idxScrollRef.current?.scrollTo({ x: next, y: 0, animated: true });
    },
    [idxContentW, idxViewportW],
  );

  /**
   * ⚠️ 用户需求（本轮）：「可以按住这个上证指数往左右拉动」
   * —— 即**按住指数卡横向拖动**时，整条指数卡跟着走。
   *
   * 实现：`PanResponder` 挂在每张指数卡的**外层 View** 上，
   * 横向位移直接换算成 ScrollView 的 `scrollTo`。
   *
   * ⚠️ **必须用「捕获阶段」抢 responder**（`onMoveShouldSetPanResponderCapture`）：
   *   指数条是一个**横向 ScrollView**，它会在冒泡阶段抢走 responder，
   *   导致卡片上的 `onMoveShouldSetPanResponder` **永远不触发**。
   *   实测：改用普通冒泡时，拖动 140px 只让 scrollLeft 动了 10px（被 ScrollView 接管）。
   *   改用捕获阶段后，卡片在冒泡前先拿到 responder ⇒ 拖动完全由卡片控制。
   *
   * ⚠️ 纵向位移大于横向时不抢（避免影响页面纵向滚动）。
   *
   * ⚠️ `PanResponder.create` 放在 `useEffect` 里创建：
   *   在 `useMemo` 中创建会触发 React Compiler 的
   *   「Cannot access refs during render」规则（memo 工厂是渲染期作用域）。
   */
  const idxPanStart = useRef(0);
  const [idxPanHandlers, setIdxPanHandlers] = useState<Record<string, unknown>>({});
  useEffect(() => {
    const responder = PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      /**
       * ⚠️ 捕获阶段抢 responder —— 见上方说明。
       */
      onMoveShouldSetPanResponderCapture: (_e, g) =>
        Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy),
      onMoveShouldSetPanResponder: () => false,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        idxPanStart.current = idxScrollXRef.current;
      },
      onPanResponderMove: (_e, g) => {
        const max = Math.max(0, idxContentW - idxViewportW);
        const next = Math.max(0, Math.min(max, idxPanStart.current - g.dx));
        idxScrollXRef.current = next;
        idxScrollRef.current?.scrollTo({ x: next, y: 0, animated: false });
        setIdxScrollX(next);
      },
    });
    setIdxPanHandlers(responder.panHandlers as unknown as Record<string, unknown>);
  }, [idxContentW, idxViewportW]);

  /**
   * 首次布局后把指数条滚到原型一致的初始位置（scrollLeft = 12）。
   *
   * RN 的 `contentOffset` prop 在首帧挂载时**不生效**（Web / Native 均如此），
   * 必须等布局完成后再调用 `scrollTo`。
   */
  useEffect(() => {
    const t = setTimeout(() => {
      idxScrollRef.current?.scrollTo({ x: IDX_INIT_OFFSET, y: 0, animated: false });
    }, 0);
    return () => clearTimeout(t);
  }, []);

  /**
   * ⚠️⚠️ **2026-11-19** —— 下拉刷新（**APK 修复**）。
   *
   * ## 根因（与 `OpenScreen` / `MyFundsScreen` 同源）
   *
   * RN 在 Android 上把 ScrollView 包进 `AndroidSwipeRefreshLayout`
   * （见 `react-native/Libraries/Components/ScrollView/ScrollView.js` L1938），
   * 而 `SwipeRefreshLayout` 在 `refreshing === true` 时会**吞掉下拉手势**。
   *
   * ⇒ `refreshQuotes()` 若不 resolve（后端不响应），刷新圈会**永久转** ⇒ 永远拉不动。
   *
   * ## 修复
   *
   * 加 **12s 超时兜底** ⇒ 刷新圈一定会停。
   */
  const onRefresh = useCallback(() => {
    setRefreshing(true);
    const done = () => setRefreshing(false);
    const timer = setTimeout(done, 12000);
    Promise.resolve(refreshQuotes())
      .catch(() => undefined)
      .then(() => {
        clearTimeout(timer);
        done();
      });
  }, [refreshQuotes]);

  /**
   * 打开个股 / 指数详情页。
   *
   * ⚠️ **防连点**（2026-11-12 用户反馈「多点几次就闪退」）：
   *   `navigate('Detail')` 在当前页**不是** Detail 时会 **push 新路由**。
   *   连点几次指数卡 ⇒ 栈里被压入多个 Detail 路由 ⇒ 回退时需要按多次返回，
   *   看起来就像「自动跳回去」；再叠加渲染异常就会闪退。
   *
   * ⇒ 这里加一个**短锁**（400ms），同一点击只触发一次跳转。
   */
  const detailLock = useRef(false);
  const openDetail = useCallback(
    (code: string) => {
      if (detailLock.current) return;
      detailLock.current = true;
      setTimeout(() => {
        detailLock.current = false;
      }, 400);
      navigation.navigate('Detail', { code });
    },
    [navigation],
  );

  /**
   * 功能入口统一走 `goToFeature`，避免各入口跳错页。
   *
   * ⚠️ **门禁**（原型 `index.html` L2028 / L2171 / L2177 / L2191 / L2209 / L2357 / L2394 / L2416）：
   *   - `needAcct()`（需已开户）：转入资金 / 转出资金 / 资金转换 / 货币兑换 /
   *     资产账户(账户中心) / 资金明细 / 手续费明细(费用明细)
   *   - `needLogin()`（仅需登录）：资产(我的资金) / 订单(我的订单)
   */
  const openFeature = useCallback(
    (name: string) => {
      /**
       * ⚠️⚠️ **2026-11-19** —— 「在线客服」进 **App 内嵌 WebView**
       * （`CustomerServiceWebScreen`），不跳系统浏览器。
       */
      if (name === '在线客服') {
        navigation.navigate('CustomerServiceWeb');
        return;
      }
      /** 原型 `F.我的新股 = () => F.新股IPO('我的认购')` */
      if (name === '我的新股') {
        navigation.navigate('Ipo', { tab: 'mine' });
        return;
      }
      /** 资金流向：带上当前市场 Tab，进页面直接落在对应市场 */
      if (name === '资金流向') {
        const goFlow = () => navigation.navigate('FundFlow', { market: mkt });
        if (ACCOUNT_REQUIRED_FEATURES.has(name)) {
          guardAccount(goFlow);
          return;
        }
        if (LOGIN_REQUIRED_FEATURES.has(name)) {
          guardLogin(goFlow);
          return;
        }
        goFlow();
        return;
      }
      const go = () => {
        const route = FEATURE_ROUTES[name];
        if (route) {
          navigation.navigate(route as never);
        } else {
          navigation.navigate('Feature', { name });
        }
      };
      if (ACCOUNT_REQUIRED_FEATURES.has(name)) {
        guardAccount(go);
        return;
      }
      if (LOGIN_REQUIRED_FEATURES.has(name)) {
        guardLogin(go);
        return;
      }
      go();
    },
    [guardAccount, guardLogin, mkt, navigation],
  );

  /**
   * ⚠️ **热门股票 —— 纯后端**（2026-11-12）。
   *
   * 之前用静态 `HOT_STOCKS`（含 mock 假标的）⇒ 热门列表会出现
   * 后端根本没有的「工商银行 / 中国移动 / 安踏体育 …」。
   *
   * ⇒ 现在：从**当前市场的后端行情**里取前 N 只，并**剔除指数**
   *   （指数在上面的指数卡区已经展示）。
   *
   * 后端未就绪 ⇒ 空列表（不再用静态假标的兜底）。
   *
   * ⚠️ **2026-11-13：改为按涨跌幅降序**（原按后端返回顺序 = 静态表序，无意义）。
   *
   * 依据：后端 `prev` 不可信（CN/HK 100% `p == prev`），
   *   ⇒ 排序键必须用 `calcChange()`（它会用后端 `change` 反推涨跌幅），
   *   **不能**用 `p - prev` 自算。
   *
   * ⚠️ **不能直接拿 `q.change` 当百分比排**（2026-11-14 实测复核）：
   *   实测 A股 `quotes.change = 1.77` 本身就是**涨跌幅 %**（不是涨跌额）；
   *   而美股 `gb_nvda` 的 `quotes.change = -4.86` 则**不可用**
   *   （真实涨跌幅是 `+0.08%`）⇒ 直接排会把美股排反。
   *
   * ⭐⭐ **2026-11-19 P0 性能** —— 数据源从 `/market/quotes`（200 条）改成
   * **`/market/rank?type=gain`**（20 条）。
   *
   * ## 为什么
   *
   * 原实现要从该市场**全部 200 条行情**里排序取前 10 ⇒
   * 必须拉全量 ⇒ 实测 **3.7 ~ 28.8 秒**（HK 最慢）⇒ 常被 15 秒超时掐断
   * ⇒ **热门榜空白**。
   *
   * 而 `/market/rank?type=gain&market=XX` **直接就是涨幅榜**（20 条），
   * 实测 CN **372ms** / HK **157ms** ⇒ 快 10~100 倍。
   *
   * ⚠️ **注意**：`/market/rank` 返回的 `change` 字段是**涨跌幅 %**
   *   （实测 CN `301391` p=55.98 prev=46.66 change=19.97 ⇒
   *    (55.98-46.66)/46.66 = 19.97% ✓），
   *   且 `prev` **可信**（`prev !== p`）⇒ `calcChange()` 走「昨收可信」分支，
   *   自算结果与后端一致 ⇒ 三市场行为统一。
   */
  const [hotRank, setHotRank] = useState<ApiRankItem[]>([]);
  /** ⚠️ **2026-11-19 P0** —— 热门榜加载态（用于「加载中」占位） */
  const [hotLoading, setHotLoading] = useState(true);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.market.fetchRank('gain', mkt, 1, 20).then(
      (r) => {
        if (!alive) return;
        const list = r?.list ?? [];
        setHotRank(list);
        setHotLoading(false);
        /**
         * ⭐⭐ **2026-11-23 修复** —— **把热门榜写进静态行情表**。
         *
         * ## 根因（用户反馈「首页自选点击 + 号不会添加自选」）
         *
         * `/market/rank` **不经过** `applyRemoteQuotes()` ⇒ 热门榜的代码
         * **不在** `ALL_QUOTES` 里 ⇒
         *
         * 1. `WatchScreen` 的 `visible` 过滤：
         *    `watchlist.filter((c) => findQuote(c))`
         *    ⇒ `findQuote(code)` 返回 `undefined` ⇒ **该股被丢弃**
         *    ⇒ 用户点了「+」，切到自选页却**看不到** ⇒ 以为没添加成功；
         * 2. `StockRow` 里 `findQuote(code)` 也是 `undefined`
         *    ⇒ 行里**缺代码**、缺交易所徽标。
         *
         * ## 修复
         *
         * 榜单数据转成 `Quote` 写入静态表 ⇒ 自选页 / 详情页立刻能取到。
         */
        if (list.length) {
          applyRemoteQuotes(
            list
              .filter((x) => x.code && !isIndexCode(x.code))
              .map(
                (x): Quote => ({
                  code: x.code,
                  name: x.name,
                  mkt,
                  p: x.p,
                  prev: x.prev,
                  d: 2,
                  idx: false,
                  /**
                   * ⚠️ `/market/rank` 的 `change` 是**涨跌幅 %**，
                   *   而 `Quote.change` 语义是**涨跌额**
                   *   ⇒ 传 `undefined`，让 `calcChange()` 走「昨收可信」分支自算
                   *     （实测与后端 `change` 一致）。
                   */
                  change: undefined,
                  exch: mkt === 'CN' ? (x.code.startsWith('6') ? 'SH' : 'SZ') : mkt,
                }),
              ),
          );
        }
      },
      () => {
        if (alive) setHotLoading(false);
      },
    );
    return () => {
      alive = false;
    };
  }, [mkt]);

  const hotCodes = useMemo(() => {
    const fromBackend = hotRank
      .filter((r) => r.code && !isIndexCode(r.code))
      .map((r) => ({
        code: r.code,
        /** 涨跌幅（%）—— 由 `calcChange` 按市场分流换算 */
        pct: calcChange(r.p, r.prev, r.change).pct,
      }));
    /** 涨跌幅降序；同值时保持后端返回顺序（稳定） */
    fromBackend.sort((a, b) => b.pct - a.pct);
    return fromBackend.slice(0, 10).map((x) => x.code);
  }, [hotRank]);

  /**
   * ⚠️ **2026-11-19 P0** —— 热门榜的**完整数据**直接用 `/market/rank` 的返回值。
   *
   * `/market/rank` 已经返回了 `{code, name, p, prev, change}` ——
   * 正是 `StockRow` 需要的全部字段 ⇒ **不需要再发第二个请求**。
   *
   * （之前额外用 `?codes=` 精确拉一遍，其实**完全多余**。）
   */
  const hotRows = useMemo(() => {
    const map = new Map<string, ApiRankItem>();
    for (const r of hotRank) {
      if (r.code && !isIndexCode(r.code)) map.set(r.code, r);
    }
    return map;
  }, [hotRank]);

  /** 热门列表标题 */
  const hotTitle = mkt === 'HK' ? '热门港股' : mkt === 'US' ? '热门美股' : '热门A股';

  /**
   * ⚠️ **区块顺序按原型 `20261102.html` `renderMarket()` 逐 tab 分支对齐**：
   *   港股: head(HK) → IPO 卡 → distHtml(HK) → rankList('热门港股') → earnHtml(财报日历)
   *   美股: head(US) → distHtml(US) → earnHtml(财报日历) → rankList('热门美股')
   *   A股 : head(CN) → distHtml(CN) → 行业板块 → rankList('热门A股')
   *
   * 即：**港股是「热门」在前、「财报」在后**，与美股相反。
   */
  const hotFirst = mkt === 'HK';

  /** 热门列表区块（原型 `rankList`） */
  const hotSection = (
    <Block>
      <SectionHeader title={hotTitle} sub="点击 + 加入自选" />
      {/**
       * ⭐⭐ **2026-11-19 P0** —— **加载中占位**。
       *
       * ## 为什么
       *
       * 改动前热门榜要等一个 **3.7 ~ 28.8 秒**的请求，
       * 期间区块**完全空白** ⇒ 用户看到的是「这个列表没有数据」，
       * 而不是「还在加载」⇒ 误以为功能坏了。
       *
       * 现在请求只要 **~400ms**，但网络再慢也可能有 1~2 秒 ⇒
       * 仍然需要占位 ⇒ 明确区分「加载中」与「无数据」。
       */}
      {hotLoading && hotCodes.length === 0 ? (
        <View style={st.hotPlaceholder}>
          <ActivityIndicator size="small" color={colors.t3} />
          <Text style={[st.hotPlaceholderText, { color: colors.t3, fontSize: 13 * fontScale }]}>
            加载中…
          </Text>
        </View>
      ) : null}
      {hotCodes.map((code, i) => {
        /** ⚠️ **2026-11-19 P0** —— 直接用 `/market/rank` 的数据渲染（免掉第二个请求） */
        const r = hotRows.get(code);
        return (
          <StockRow
            key={code}
            code={code}
            mode="hot"
            first={i === 0}
            onPress={() => openDetail(code)}
            showAdd
            /**
             * ⭐ **2026-11-14 用户需求** —— 「热门A股，港股，美股，都没有涨跌幅，需要加上」。
             *
             * ⇒ 热门列表**强制显示涨跌幅色块**（`mode="hot"` 默认不显示）。
             */
            showPct
            watched={watchlist.includes(code)}
            onAddWatch={() => toggleWatch(code)}
            override={
              r
                ? {
                    name: r.name,
                    p: r.p,
                    prev: r.prev,
                    d: 2,
                    mkt: mkt,
                    /**
                     * ⚠️ **2026-11-19** —— 补 `code`（静态表里可能没有该标的）
                     * 和 `exch`（原型 `20261102.html` L1444：
                     * `<span class="mk ${x.mkt}">${x.mkt==='CN'?(x.code.startsWith('6')?'SH':'SZ'):x.mkt}</span>`）。
                     */
                    code: r.code,
                    exch:
                      mkt === 'CN' ? (r.code.startsWith('6') ? 'SH' : 'SZ') : mkt,
                    /**
                     * ⚠️ `/market/rank` 的 `change` 是**涨跌幅 %**，
                     *  但 `StockRow` 的 `override.change` 语义是**涨跌额**
                     *  ⇒ 这里传 `undefined`，让它走 `calcChange(p, prev, undefined)`
                     *    的「昨收可信」分支自算（实测与后端一致）。
                     */
                    change: undefined,
                  }
                : undefined
            }
          />
        );
      })}
    </Block>
  );

  /** 财报日历区块（原型 `earnHtml`） */
  const earnSection = (
    <Block>
      <SectionHeader
        title="财报日历"
        extra="›"
        onPressExtra={() => openFeature('财报日历')}
      />
      <View style={st.earnings}>
        {/**
         * ⚠️ **后端接入（2026-11-12）** —— 财报预告改为**后端数据**。
         *
         * 之前用静态 `EARNINGS_LIST`（谷歌A / 微软 / 科磊）⇒ 市场页显示的是**假财报**。
         * ⇒ 现在用 `GET /news/earnings-calendar` 的前 2 条。
         *
         * ⚠️ 后端结构：`{dayOffset, date, name, code, slot, eps, rev}`。
         */}
        {remoteEarnings.slice(0, 2).map((e, i) => (
          <ScalePressable
            key={e.code || `${e.name}-${i}`}
            onPress={() => e.code && openDetail(e.code)}
            scale={0.98}
            duration={120}
            style={[
              st.earnRow,
              {
                borderLeftWidth: i > 0 ? 1 : 0,
                borderLeftColor: colors.line,
              },
            ]}
          >
            <View style={st.earnCo}>
              <View style={st.earnLogo}>
                <Text style={{ color: colors.t1, fontWeight: '700', fontSize: 11 }}>
                  {(e.code || e.name).slice(0, 4)}
                </Text>
              </View>
              <View>
                <Text style={[st.earnName, { color: colors.t1, fontSize: 13.5 * fontScale }]}>
                  {e.name}
                </Text>
                <Text style={{ color: colors.t3, fontSize: 12 * fontScale, marginTop: 2 }}>
                  {/**
                   * ⚠️ **2026-11-29** —— 原型是 `10-28 盘后`（**日期 + 盘前盘后**）
                   *   （`20261102.html` L1515：`<small>10-28 盘后</small>`）
                   * ⇒ 之前只显示「盘后」⇒ 少了日期，看不出是哪天的财报。
                   */}
                  {[
                    e.date?.slice(5) ?? '',
                    (e.slot ?? '').replace('发布', ''),
                  ]
                    .filter(Boolean)
                    .join(' ')}
                </Text>
              </View>
            </View>
            <Text style={{ color: colors.t2, fontSize: 12 * fontScale }}>
              预估营收{' '}
              {/**
               * ⚠️ **2026-11-29** —— `rev` 现在是**金额**（`11.46B`）不是增速 % ⇒ 用中性色。
               */}
              <Text style={{ color: colors.t1, fontWeight: '600' }}>
                {e.rev ? String(e.rev) : '—'}
              </Text>
            </Text>
          </ScalePressable>
        ))}
      </View>
    </Block>
  );

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      {/**
       * ⚠️ **不要**在 `Header` 外面再加 `paddingTop: insets.top` ——
       *    留白已由 `Header` 内部的渐变容器承载（渐变铺到屏幕顶边）。
       *    若在外面加，状态栏那一条会露出 `colors.bg`（灰），
       *    在渐变头部上方形成一条**灰色断层**。
       */}
      <Header
        title="市场"
        subtitle="MARKETS"
        right={
          <>
            <HeaderIcon onPress={cycleTheme} accessibilityLabel="切换主题">
              <Palette size={22} color={headerFg} />
            </HeaderIcon>
            <HeaderIcon onPress={() => navigation.navigate('Search')} accessibilityLabel="搜索">
              <Search size={22} color={headerFg} />
            </HeaderIcon>
            <MailButton
              color={headerFg}
              onPress={() => navigation.navigate('Messages')}
            />
          </>
        }
        bottom={
          <>
            {/* 原型 `.hd` 内依次为 `.tabs` 与 `.ticker`（index.html:1008） */}
            <TabBar
              tabs={MARKET_TABS}
              value={tab}
              onChange={setTab}
              more={
                <MoreButton
                  color={headerFg}
                  onPress={() => navigation.navigate('ChannelManage', { scope: 'market' })}
                />
              }
            />
            <Ticker codes={tickerCodes} onPressCode={openDetail} />
          </>
        }
      />

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + TABBAR_CONTENT_PADDING }}
        showsVerticalScrollIndicator={false}
        /**
         * ⭐ **2026-11-16 性能** —— Android 上裁剪屏幕外的子视图。
         *
         * 默认 `false` ⇒ ScrollView **一次性创建所有子视图**
         * （行情页有指数卡 + 宫格 + 榜单 + 频道流，节点数上百）
         * ⇒ 首屏渲染慢、滚动时掉帧。
         *
         * ⚠️ 只在 Android 开启 —— iOS 上 `removeClippedSubviews` 反而会导致
         *    边缘内容闪烁（RN 已知问题）。
         */
        removeClippedSubviews={Platform.OS === 'android'}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.ac} />
        }
      >
        {/**
         * ⚠️⚠️ **2026-11-29 用户要求** —— **休市日提示横幅已从所有市场移除**。
         *
         * 原来这里渲染 `<HolidayBanner notice={holidayNotice} />`
         * （文案：「今日 A 股休市 · 展示的是 11 月 27 日收盘快照 · 下次交易 11 月 30 日」）
         * ⇒ 用户要求「这个提示全部市场去掉」⇒ **整块删除**。
         *
         * ⚠️ 组件 `src/components/HolidayBanner.tsx` / Hook `src/hooks/useMarketHoliday.ts`
         *   / 工具 `src/utils/marketHoliday.ts` **已一并删除**（全项目零引用）。
         */}

        {/* ---------------- head：市场名 + 状态 + 指数卡 + 功能宫格 ---------------- */}
        <Block style={st.blockNoMargin}>
          <SectionHeader title={MK_NAME[mkt]} sub={MKT_STATUS[mkt]} />
          {/* 原型 `.icards { display:flex; gap:8px; padding:0 12px 10px; overflow-x:auto; scroll-snap-type:x mandatory }`
              `.icard { flex:none; width:calc((100% - 16px)/3); scroll-snap-align:start }`
              → 一屏恰好 3 张，第 4 张露出一点提示可横向滚动；
              吸附间隔为「卡片宽 + 8px 间隙」，保证每张卡对齐吸附。

              ⚠️ 原型 `.icards` **不在**滚动条隐藏名单内
              （`components.css` L754 的隐藏名单只有 `.scroll/.hs/.pager/.car-tr/.seg/.qk`），
              因此原型在指数卡下方会绘制一条 4px 细滚动条（强调色 45% 透明度）。
              RN 端用 `ThinHScrollBar` 自绘等价的 4px 滑块。 */}
          <View style={st.idxWrap}>
            <ScrollView
              ref={idxScrollRef}
              horizontal
              showsHorizontalScrollIndicator={false}
              snapToInterval={cardW + 8}
              decelerationRate="fast"
              scrollEventThrottle={16}
              onScroll={onIdxScroll}
              contentContainerStyle={st.icardsScroll}
              style={st.icardsScrollWrap}
            >
              {idxCodes.map((code) => (
                /**
                 * ⚠️ 用户需求（本轮）：「可以按住这个上证指数往左右拉动」
                 * ⇒ 每张指数卡外层包一个带 `PanResponder` 的 View，
                 *   横向拖动直接驱动外层 ScrollView 滚动。
                 */
                <View
                  key={code}
                  {...idxPanHandlers}
                  style={{ width: cardW }}
                >
                  <IndexCard
                    code={code}
                    width={cardW}
                    onPress={() => openDetail(code)}
                  />
                </View>
              ))}
            </ScrollView>

            {/**
             * 原型 `.icards` 下方的 4px 细横向滚动条（仅在内容溢出时出现）。
             *
             * ⚠️ 原型的滚动条是 **overlay**（Chrome 实测 `offsetHeight === clientHeight === 89`，
             * 滚动条浮在 `.icards` 的 `padding-bottom:10px` 区域内，不占据布局高度）。
             * 故 RN 端用 `position:'absolute'` 贴在指数条底部，而不是另起一行。
             */}
            <ThinHScrollBar
              contentWidth={idxContentW}
              viewportWidth={idxViewportW}
              scrollX={idxScrollX}
              inset={0}
              onDragTo={onIdxBarDrag}
              onStep={onIdxBarStep}
              style={st.idxScrollBar}
            />
          </View>

          <View style={st.grid}>
            {GRIDS[mkt].map((item, i) => (
              <GridIcon
                key={`${item.label}-${i}`}
                icon={item.icon}
                label={item.label}
                onPress={() => openFeature(item.label)}
              />
            ))}
          </View>

        </Block>

        {/* ---------------- 港股 IPO 信息卡 ---------------- */}
        {mkt === 'HK' ? (
          <ScalePressable
            onPress={() => guardAccount(() => navigation.navigate('Ipo'))}
            scale={0.98}
            translateY={1}
            duration={120}
            /**
             * 原型 `.blk.ipo` —— 卡片本体：
             *   `20261102.html` L37169 `.ipo{padding:10px 14px}`
             *   `20261102.html` L40735 `.blk,.loginbar,.lbar,.mgrid,.menu,.theme-card{margin:12px 12px 0;border-radius:16px}`
             *   `20261102.html` L87505（`@media (max-width:480px)`）
             *     `.blk{ margin-left:8px; margin-right:8px }` ← **手机宽度下左右各 8px**
             *   `20261102.html` L40983 `.blk{box-shadow:var(--sh1),var(--hl);border:1px solid rgba(255,255,255,.6)}`
             *
             * ⚠️ RN 的 `Block` 组件默认 `marginHorizontal:12`（对应桌面宽度），
             *    但原型在 ≤480px（= 手机）时是 **8px**。
             *    港股 IPO 卡实测：原型 `margin:12px 8px 0` / 宽 374px，
             *    RN 原为 `margin:12px 12px 0` / 宽 366px。
             *
             * ⚠️ 暗色主题边框色：**`var(--line)` = `#1B2740`**。
             *    原型 L444 `#app[data-theme=dark] :is(.blk,..., .sub>.nav, ...)`
             *    的 `:is()` 特异度(0,3,0) 高于 L554 的 `(0,2,0)`，
             *    故最终计算值是 `var(--line)`（Chrome 实测 `rgb(27,39,64)`），
             *    **不是** `rgba(255,255,255,.05)`。
             */
            style={[
              st.ipoCard,
              {
                backgroundColor: colors.card,
                borderWidth: 1,
                borderColor: colors.isDark ? colors.line : 'rgba(255,255,255,0.6)',
                /**
                 * ⚠️ **不要**用 legacy `shadow*` / `elevation` ——
                 *    Android 上 `elevation` 会渲染成系统黑色阴影（用户实测反馈）。
                 */
                boxShadow: cardShadowCss(colors.isDark),
              },
            ]}
          >
            {/**
             * 原型 `.ipo .logo` —— 渐变文字（`background-clip:text`）。
             * RN 的 `LinearGradient` + `color:'transparent'` 不成立 → 用 `GradientText`（SVG Mask）。
             *
             * ⚠️ 原型 `.logo` 的**盒高是 40px**（`font-size:28px` 的行盒），
             *    RN 需显式给 40（原来给 36 → 卡片高度差 4px）。
             */}
            <GradientText
              colors={undefined}
              fontSize={28}
              fontWeight="900"
              fontStyle="normal"
              letterSpacing={3}
              width={96}
              height={40}
            >
              IPO
            </GradientText>
            {/**
             * 原型 `.ipo .kv{ flex:1; display:grid; grid-template-columns:1fr 1fr; gap:0 24px }`
             * —— **2×2 网格**（不是 flex-wrap 的 4 行）。
             *
             * ⚠️ RN 的 `flexWrap:'wrap'` + `width:'48%'` 会排成 **4 行**，
             *    卡片高度 162px；而原型是 2 行、高 92px（实测差 70px）。
             *    原因：原型网格列宽 = (248 - 24) / 2 = **112px**，
             *    而 48% = 119px → 119×2 + 24 = 262 > 248 → 换行。
             *
             * 解决：显式拆成 2 个行容器，每行 2 个 `flex:1` 单元格 + `columnGap:24`，
             * 等价于 `grid-template-columns:1fr 1fr; gap:0 24px`。
             */}
            <View style={st.ipoKv}>
              {[0, 1].map((row) => (
                <View key={row} style={st.ipoKvRow}>
                  {IPO_STATS.slice(row * 2, row * 2 + 2).map((s) => (
                    <View key={s.label} style={st.ipoKvItem}>
                      <Text style={[st.ipoKvLabel, { color: ipoKvColor }]}>{s.label}</Text>
                      <Text style={[st.ipoKvValue, { color: ipoKvColor }]}>{s.value}</Text>
                    </View>
                  ))}
                </View>
              ))}
            </View>
          </ScalePressable>
        ) : null}

        {/* ---------------- 市场涨跌分布 ---------------- */}
        <Block>
          <SectionHeader title="市场涨跌分布" />
          <DistributionChart items={distItems} />
        </Block>

        {/* ---------------- 行业板块（仅 A股，原型 `.ind`） ---------------- */}
        {mkt === 'CN' ? (
          <Block>
            <SectionHeader
              title="行业板块"
              extra="›"
              onPressExtra={() => openFeature('行业板块')}
            />
            <View style={st.sectors}>
              {sectorItems.slice(0, 3).map((sector, si) => (
                <ScalePressable
                  key={sector.name}
                  /**
                   * ⭐⭐ **2026-11-28** —— **直接进该板块的详情**。
                   *
                   * 原型 `openSector(n, v, lead)` = 点哪个板块就进哪个板块
                   * ⇒ 之前跳到「板块列表」再点一次（且列表点击在 Web 端
                   *    经常点不中）⇒ 用户反馈「行业板块点进去是空的」。
                   */
                  onPress={() =>
                    navigation.navigate('Sector', {
                      sector: {
                        name: sector.name,
                        change: sector.change,
                        leader: sector.leader,
                      },
                    })
                  }
                  scale={0.97}
                  translateY={1}
                  duration={120}
                  /**
                   * 原型 `components.css` L145：`.ind>div+div { border-left:1px solid var(--line) }`
                   * —— 仅第 2 项起画左侧 1px 竖分隔线。
                   */
                  style={[st.sectorItem, si > 0 ? { borderLeftWidth: 1, borderLeftColor: colors.line } : null]}
                >
                  <SectorRow
                    name={sector.name}
                    change={sector.change}
                    leader={sector.leader}
                    /**
                     * ⚠️ **2026-11-13** —— 领涨股涨跌幅。
                     *
                     * 之前是**写死的 `20`**（假数据）⇒ 页面恒显示 `+20.00%`。
                     *
                     * 后端 `/market/sectors` **只返回板块 `change` 与领涨股 `leader` 名**，
                     * **没有领涨股的涨跌幅** ⇒ 前端用行情表里该股的**真实涨跌幅**（后端 `change`）。
                     *
                     * ⚠️ 注意：板块 `change` 后端给的是**小数**（`0.02` = 2%），
                     *   而领涨股涨跌幅是**百分比**（`2.2` = 2.2%）⇒ 两者单位不同，
                     *   已在 `SectorRow` 内分别处理。
                     */
                    leaderChange={sectorLeaderPct(sector.leader)}
                  />
                </ScalePressable>
              ))}
            </View>
          </Block>
        ) : null}

        {/* ---------------- 热门列表 / 财报日历（顺序按原型逐 tab 对齐） ---------------- */}
        {/*
         * 原型 `20261102.html` `renderMarket()`：
         *   港股: ... + distHtml('HK') + rankList('热门港股',[...]) + earnHtml()
         *   美股: ... + distHtml('US') + earnHtml() + rankList('热门美股',[...])
         *   A股 : ... + distHtml('CN') + 行业板块 + rankList('热门A股',[...])
         *
         * ⇒ **港股「热门港股」在前、「财报日历」在后**；美股相反。
         */}
        {hotFirst ? hotSection : null}
        {mkt === 'HK' || mkt === 'US' ? earnSection : null}
        {!hotFirst ? hotSection : null}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  /**
   * 头部图标间距由 `Header` 内部的 `.hd-icons { gap:16px }` 容器负责，
   * 页面层不再包裹额外容器（否则 gap 会被抵消，图标会挤在一起）。
   */
  scroll: { flex: 1 },
  blockNoMargin: { marginTop: 8 },

  /** 原型 `.icards { display:flex; gap:8px; padding:0 8px 10px }`（手机宽度 ≤480px） */
  icardsScroll: {
    paddingHorizontal: 8,
    paddingBottom: 10,
    gap: 8,
    /**
     * 交叉轴不拉伸 —— 原型 `.icard { flex:none }`，卡片高度由内容决定（79px）。
     * RN 横向 ScrollView 默认 `align-items:stretch`，会把卡片撑到容器高。
     */
    alignItems: 'flex-start',
  },
  /** 横向滚动容器自身高度由内容决定 */
  icardsScrollWrap: { flexGrow: 0 },
  /** 指数条定位容器（供 overlay 滚动条绝对定位） */
  idxWrap: { position: 'relative' },
  /**
   * 原型的 `.icards` 横向滚动条是 overlay（浮在 `padding-bottom:10px` 区域内，
   * 不占布局高度）→ RN 端绝对定位贴在指数条底部。
   */
  idxScrollBar: {
    position: 'absolute',
    left: 0,
    bottom: 0,
  },

  /** 原型 `.grid { grid-template-columns:repeat(4,1fr); row-gap:20px; padding:12px 6px 16px }` */
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 20,
    paddingHorizontal: 6,
    paddingTop: 12,
    paddingBottom: 16,
  },

  /**
   * ⚠️ 原型 `.dots`（分页指示点）在**市场页不渲染** ——
   *    `20261102.html` `renderMarket()` 三个 tab 分支均无 `.dots` 元素；
   *    `.dots` 仅存在于自选页 `renderWatch()`（L1260 / L1459）。
   *    用户需求 2 要求删除市场页那个「无效果的小点」，
   *    故这里**不再保留** `dots` / `dot` 样式条目（原本也从未被引用）。
   */

  /**
   * 原型 `.ipo { display:flex; align-items:center; padding:10px 14px }`
   * （`20261102.html` L37169；`@media (max-width:480px)` 下 `.blk` 左右外边距为 **8px**）
   */
  ipoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginTop: 12,
    marginHorizontal: 8,
    borderRadius: 16,
    overflow: 'hidden',
  },
  /** 原型 `.ipo .logo { width:96px; font-size:28px }` —— 由 `GradientText` 承载 */
  /**
   * 原型 `.ipo .kv{ flex:1; display:grid; grid-template-columns:1fr 1fr; gap:0 24px }`
   *
   * ⚠️ 必须是 **2 列网格**：原型 4 个统计项排成 2×2，卡片高 92px；
   *    RN 若用 flex-wrap 则排成 4 行，卡片高达 162px（实测差异 70px）。
   *    原因：原型网格列宽 = (248 - 24) / 2 = **112px**，
   *    而 `width:'48%'` = 119px → 119×2 + 24 = 262 > 248 → 换行。
   *
   * 这里拆成 2 个行容器，每行 2 个 `flex:1` 单元格 + `columnGap:24`，
   * 等价于 `grid-template-columns:1fr 1fr; gap:0 24px`。
   */
  ipoKv: { flex: 1 },
  ipoKvRow: { flexDirection: 'row', columnGap: 24 },
  /**
   * 原型 `.ipo .kv div{ display:flex; justify-content:space-between; padding:8px 0; font-size:13px; color:#333 }`
   * `20261102.html` L41199 `.ipo .kv div{ border:0 }` ← **无分隔线**
   */
  ipoKvItem: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
  },
  /** 原型 `.ipo .kv div{ font-size:13px }` */
  ipoKvLabel: { fontSize: 13 },
  /** 原型 `.ipo .kv div b.num{ font-weight:700; font-size:13px }` */
  ipoKvValue: { fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: 0.2 },

  /** 原型 `.ind { display:flex; padding:4px 0 16px }` */
  sectors: {
    flexDirection: 'row',
    paddingVertical: 4,
    paddingBottom: 16,
  },
  sectorItem: { flex: 1, alignItems: 'center' },

  /** 原型 `.ec { display:flex; padding:4px 0 14px }` */
  earnings: { flexDirection: 'row', paddingVertical: 4, paddingBottom: 14 },

  /**
   * ⚠️ **2026-11-19 P0** —— 热门榜「加载中」占位。
   *
   * 目的：把「还在加载」和「没有数据」区分开，
   * 否则用户看到空白会以为功能坏了。
   */
  hotPlaceholder: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 28,
  },
  hotPlaceholderText: {},
  earnRow: {
    flex: 1,
    paddingHorizontal: 16,
    borderLeftWidth: 1,
  },
  earnCo: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  earnLogo: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#F3F3F3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  earnName: { fontWeight: '500' },
});
