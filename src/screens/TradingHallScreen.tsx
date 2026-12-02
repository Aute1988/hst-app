/**
 * 交易大厅 —— 对应原型 `组件/功能页/58_交易大厅.html`
 *
 * 结构（严格对齐原型 `.tdh-*`）：
 *   1. `.tdh-top`  搜索框（`.pk-s`）
 *   2. `.seg`      A股 / 港股 / 美股 市场切换
 *   3. `.fcard`    `.tdh-c` 可用资金 + 交易方式 + 存入按钮
 *   4. `.fcard`    `.tdh-r` 行情列表（可排序，实时行情 + `.flash` 闪烁）
 *
 * ⚠️ 几何基线（实测自金标页，`--z:1` 归一化后）：
 *   - `.pk-s`   h=38 / radius 19 / bg `#F1F3F7`（暗色 `#18223A`）/ 搜索图标 16px `#98A1B2`
 *   - `.tdh-c`  padding 14 / gap 14 / 两个 `div` 均 `flex:1` / `small` 11px `#98A1B2`
 *               / `b` 15px **700**（原型 `b` 默认 bold）
 *   - `.tdh-r`  grid `1.5fr 1fr 1fr 1.05fr` / gap 6 / padding `11px 14px`
 *               / 上边框 `1px rgba(120,135,165,.1)`
 *   - `.tdh-h`  表头无上边框 / 11px `#98A1B2` / 第 2~4 列 `text-align:right`
 *   - `.tdh-pc` 色块 `min-width:64` / `padding:4px 0` / radius 6 / 12.5px 600 / 白字
 *   - `.tdh-b i` 买卖按钮 30×28 / radius 8 / 12.5px 600 / 白字
 *
 * 动效 / 交互：
 *   - `.tdh-b i:active { transform: scale(.92) }`  买卖按钮按压
 *   - `.flash` fl .6s                                价格刷新闪烁
 */
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, TextInput, StyleSheet, Animated, Platform, FlatList } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { NUM_TEXT_STYLE } from '../theme/tokens';
import { cardShadowCss } from '../theme/shadows';
import { NavBar } from '../components/ui';
import { SegRow } from '../components/forms';
import { ScalePressable } from '../components/press';
import { ALL_QUOTES, MARKET_RULES } from '../data/quotes';
import { WALLET, HOLDINGS, type Currency } from '../data/funds';
import { fxOrDash, fmtPercent, calcChange } from '../utils/format';
import { useFlash } from '../hooks/useAnimations';
import { useQuotesVersion, useLiveQuote } from '../hooks/useLiveQuotes';
import { useAccountGuard } from '../hooks/useAccountGuard';
import { useTradePermGuard } from '../hooks/useTradePermGuard';
import { useRemoteMarketPaged, useRemoteFunds, useFundsVersion } from '../hooks/useRemoteData';
import { Search } from '../icons/generated';
import { applyRemoteQuotes } from '../api/remoteCache';
import * as api from '../api';
import type { RootStackParamList } from '../navigation/routes';
import type { MarketKey, Quote } from '../types/market';

type Nav = NativeStackNavigationProp<RootStackParamList>;

type SortKey = 'price' | 'pct' | 'held';

const MK_OPTIONS: { label: string; value: MarketKey }[] = [
  { label: 'A股', value: 'CN' },
  { label: '港股', value: 'HK' },
  { label: '美股', value: 'US' },
];

const MK_CUR: Record<MarketKey, Currency> = { CN: 'CNY', HK: 'HKD', US: 'USD' };

/** 原型弱色 `#98A1B2`（`.tdh-c small` / `.tdh-h` / `.tdh-r small`） */
const WEAK = '#98A1B2';

/**
 * ⭐⭐ **2026-11-29（P0）—— 行高（`.tdh-r`）**。
 *
 * `.tdh-r{ padding:11px 14px; gap:6px }` + 内容行高 ≈ 48px
 * ⇒ 行高固定 ⇒ `FlatList` 的 `getItemLayout` 可以直接给出长度
 * ⇒ **跳过行测量**（少 5,500 次 measure）。
 */
const ROW_HEIGHT = 48;

/**
 * 交易方式说明（原型 `.tdh-c` 第二格）
 *
 * ⚠️ 用户需求 5：港股 / 美股**只有市价交易**（去掉限价单按钮）。
 *    ⇒ 只有 A 股显示「限价 / 市价」，港美股显示「市价」。
 */
function tradeModeText(mkt: MarketKey): string {
  const r = MARKET_RULES[mkt];
  const modes: string[] = [];
  if (r.limit) modes.push('限价');
  if (r.market) modes.push('市价');
  const extra = r.ipo ? ' · 支持新股申购' : '';
  return `${modes.join(' / ')}${extra}`;
}

/* ------------------------------------------------------------------ *
 * 行情行 —— 对应原型 `.tdh-r`
 * 实时价格 + `.flash` 闪烁；涨跌幅为色块 `.tdh-pc`
 * ------------------------------------------------------------------ */

/**
 * ⭐⭐⭐ **2026-11-29（P0）—— `TradeRow` 用 `memo` 包裹**。
 *
 * ## 为什么
 *
 * 交易大厅有 **5,500+ 行**，每行都订阅 `useLiveQuote(code)`
 * （`useSyncExternalStore`）⇒ 每次行情轮询（5 秒）**全局版本号 +1**
 * ⇒ **5,500 个订阅者全部被唤醒** ⇒ 全部重渲染。
 *
 * ⇒ `memo` 后：只有**价格真的变了**的行才会重渲染
 * ⇒ 一轮轮询通常只有几十行价格变动 ⇒ 重渲染量从 5,500 降到 ~50。
 *
 * ⚠️ **为什么 `memo` 生效** —— 传入的 `quote` 必须是**稳定引用**：
 *    `list` 的 `useMemo` 里 `it.q` 来自 `ALL_QUOTES[code]`（静态表，引用稳定）
 *    ⇒ `memo` 的浅比较能命中。
 */
const MemoTradeRow = memo(TradeRow);

function TradeRow({
  code,
  quote,
  held,
  onPress,
  onBuy,
  onSell,
}: {
  code: string;
  /**
   * ⚠️ **2026-11-23** —— 行情覆盖（搜索结果用）。
   *
   * 搜索结果来自后端 `/market/search`，可能**不在**静态行情表里
   * ⇒ 直接用传入的 `quote` 渲染，不再依赖 `ALL_QUOTES[code]`。
   */
  quote?: Quote;
  held: number;
  onPress: () => void;
  onBuy: () => void;
  onSell: () => void;
}) {
  const { colors, fontScale, up, down } = useTheme();
  /**
   * ⚠️ **2026-11-23** —— 行情**优先取本行传入的 `quote`**。
   *
   * 之前只读静态表 `ALL_QUOTES[code]`
   * ⇒ 搜索结果（后端 `/market/search` 返回的标的）**可能不在静态表里**
   *    ⇒ `if (!q) return null` ⇒ **整行不渲染**（用户反馈「搜索不到个股」）。
   *
   * ⇒ 现在：搜索结果通过 `applyRemoteQuotes()` **写进静态表**，
   *    同时把 `quote` 直接传进来作为**兜底**（双重保险）。
   */
  const q = quote ?? ALL_QUOTES[code];
  const live = useLiveQuote(code);
  /** 原型 `.flash` —— 价格变化闪烁 */
  const flash = useFlash(live.p);

  if (!q) return null;

  const c = live.dir === 'up' ? up : live.dir === 'down' ? down : '#999999';

  return (
    <ScalePressable
      onPress={onPress}
      scale={0.98}
      duration={120}
      translateY={1}
      style={[st.row, { borderTopColor: colors.rowLine }]}
    >
      {/* 第 1 列 `1.5fr` —— `<span><b>名称</b><small>代码 · 持 N</small></span>` */}
      <View style={st.c1}>
        <Text
          numberOfLines={1}
          style={[st.rName, { color: colors.t1, fontSize: 14 * fontScale }]}
        >
          {q.name}
        </Text>
        <Text
          numberOfLines={1}
          style={[st.rCode, { color: WEAK, fontSize: 11 * fontScale }]}
        >
          {q.code}
          {held ? ` · 持 ${held.toLocaleString('en-US')}` : ''}
        </Text>
      </View>

      {/* 第 2 列 `1fr` —— `<span class="num clr"><b data-p></b></span>` */}
      <View style={st.c2}>
        <Animated.Text
          numberOfLines={1}
          style={[
            st.rPrice,
            NUM_TEXT_STYLE,
            st.thRightText,
            { color: c, fontSize: 14 * fontScale, fontWeight: '600', opacity: flash },
          ]}
        >
          {/**
           * ⚠️ **2026-11-14 全接口实测** —— 后端美股个股全部返回 `p = 0`
           *   ⇒ 显示 `--`（诚实空状态），而不是误导性的 `0.00`。
           */}
          {fxOrDash(live.p, q.d)}
        </Animated.Text>
      </View>

      {/* 第 3 列 `1fr` —— `<span class="num"><em class="tdh-pc"></em></span>` */}
      <View style={st.c3}>
        <Text
          numberOfLines={1}
          style={[
            st.rPct,
            NUM_TEXT_STYLE,
            { backgroundColor: c, color: '#FFFFFF', fontSize: 12.5 * fontScale },
          ]}
        >
          {fmtPercent(live.pct)}
        </Text>
      </View>

      {/* 第 4 列 `1.05fr` —— `<span class="tdh-b">` */}
      <View style={st.c4}>
        <View style={st.rBtns}>
          <ScalePressable
            onPress={onBuy}
            scale={0.92}
            duration={100}
            style={[st.rBtn, { backgroundColor: up }]}
          >
            <Text style={st.rBtnText}>买</Text>
          </ScalePressable>
          <ScalePressable
            onPress={onSell}
            scale={0.92}
            duration={100}
            style={[st.rBtn, { backgroundColor: down }]}
          >
            <Text style={st.rBtnText}>卖</Text>
          </ScalePressable>
        </View>
      </View>
    </ScalePressable>
  );
}

/* ------------------------------------------------------------------ *
 * 主页面
 * ------------------------------------------------------------------ */

export function TradingHallScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale } = useTheme();

  /** 受限功能守卫（对应原型 `needAcct()`） */
  const guardAccount = useAccountGuard('account');
  /**
   * ⚠️ 交易权限守卫 —— 用户需求：
   *   **港股 / 美股未开通交易权限时，买入、卖出都提示「权益不足」。**
   */
  const guardTradePerm = useTradePermGuard();

  const [mk, setMk] = useState<MarketKey>('CN');
  const [keyword, setKeyword] = useState('');
  /**
   * ⚠️ 默认排序 = **持仓数量降序**（金标页 `58_交易大厅.html` 的 A 股三行顺序）：
   *   宁德时代(持 100) → 贵州茅台(持 10) → 中国平安(无持仓)
   *   若按涨跌幅降序则是 宁德(+2.61%) → 中国平安(+1.00%) → 贵州茅台(+0.88%)，与金标页不符。
   */
  const [sortKey, setSortKey] = useState<SortKey>('held');
  const [asc, setAsc] = useState(false);

  const cur = MK_CUR[mk];
  /** 原型 `.tdh-c` 的可用资金 = `WAL()[cur]`（`{CNY:20000, HKD:25000, USD:3000}`） */
  const available = WALLET[cur];

  /**
   * ⚠️ **2026-11-17** —— 拉真实持仓 + 资金版本号。
   *
   * 之前本页**完全不拉 `/fund/positions`** ⇒ `HOLDINGS` 一直是空数组
   * ⇒ 「持股」列恒为 0（用户看到「持仓数量 0」）。
   */
  useRemoteFunds();
  const fundsVersion = useFundsVersion();

  /**
   * ⭐⭐⭐ **2026-12-02 P0 —— 聚焦时**刷新持仓 + 余额**。
   *
   * ## 为什么需要
   *
   * 本页「持股」列（`heldMap`）和「可用资金」（`WALLET[cur]`）都是
   * 后端数据，但只在**挂载时**拉一次。
   *
   * ⇒ 用户在别的页面买入/卖出后进本页 ⇒ 持股数量还是旧的
   *    ⇒ 用户以为自己没成交。
   *
   * ## 压力
   *
   * 老后端 `/fund/wallet` + `/fund/positions` 单次 ~95~111ms，
   * 20 并发无排队（2026-12-02 实测）⇒「聚焦时拉一次」完全安全。
   *
   * ⚠️ **不轮询** —— 老后端 50 客户端轮询时 avg 从 111ms 涨到 **713ms**
   *    （最慢 8.7 秒）⇒ 资金接口**绝不能轮询**。
   */
  const { refresh: refreshFunds } = useRemoteFunds();
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      void refreshFunds().catch(() => undefined);
    }, [refreshFunds]),
  );

  /** 持股数量 */
  const heldMap = useMemo(() => {
    const map: Record<string, number> = {};
    HOLDINGS.forEach((h) => {
      map[h.code] = (map[h.code] ?? 0) + h.qty;
    });
    return map;
    /**
     * ⚠️ **2026-11-17** —— 补 `fundsVersion` 依赖。
     *
     * 原先依赖数组是 `[]` ⇒ `HOLDINGS` 是在后端返回**之后**才被写入的
     * ⇒ 首次渲染时 `HOLDINGS` 为空 ⇒ `heldMap` 永远是空
     * ⇒ **「持股」列恒为 0**。
     */
  }, [fundsVersion]);

  /**
   * ⚠️ **后端接入** —— 标的清单改为**后端真实返回的股票**。
   *
   * 之前用静态 `STOCKS_BY_MKT[mk]`（含 `mockData.ts` 的 12 只假标的）
   * ⇒ 页面上会出现后端根本没有的「工商银行 / 中信证券 / 格力电器 …」。
   *
   * ⇒ 改为拉后端行情，标的清单用后端返回的 code。
   *
   * ⚠️ **2026-11-12：纯后端** —— 后端不可用时展示空列表，
   *    不再回退静态表（否则显示的是后端没有的标的 + 静态假价）。
   *
   * ⭐⭐⭐ **2026-12-01 P0 —— 改分页**（`useRemoteMarketPaged`）。
   *
   * ## 为什么
   *
   * `FlatList` 虚拟化 ⇒ **首屏只渲染 ~30 行**，
   * 但之前要**下载整个市场**（CN 5581 条 = 727 KB 解压 / 130 KB 传输 / 440 ms）。
   *
   * ⇒ 现在首屏只取 **50 条**（6.6 KB）⇒ 滚动到底自动加载下一页。
   */
  const {
    list: backendQuotes,
    total: backendTotal,
    hasMore: hasMoreQuotes,
    loadingMore: loadingMoreQuotes,
    loadMore: loadMoreQuotes,
  } = useRemoteMarketPaged(mk);

  const backendCodes = useMemo(
    () =>
      backendQuotes
        .filter((q) => !q.idx && q.mkt === mk)
        .map((q) => q.code),
    [backendQuotes, mk],
  );
  /** ⚠️ **行情版本号** —— 后端真实价原地覆盖静态表 ⇒ memo 需依赖它 */
  const quotesVersion = useQuotesVersion();

  /* ------------------------------------------------------------------ *
   * ⭐⭐ **2026-11-23** —— **搜索改走后端**（修复「搜索框无法搜索个股」）
   * ------------------------------------------------------------------ */

  /**
   * ## 原问题（用户反馈）
   *
   * 「交易大厅的搜索框无法搜索个股」。
   *
   * ## 根因
   *
   * 原实现只在**本地**过滤 `backendCodes`：
   * ```ts
   * backendCodes.filter((code) => ALL_QUOTES[code]?.name.includes(kw) || ...)
   * ```
   * 而 `backendCodes` 来自 `GET /market/quotes` —— 该接口**只返回前 200 条**
   * （按代码排序，如 `600017` 开头）⇒ 排在 200 名之后的股票
   * （`000001` / `000589` / `601398` 之后的大量标的）**根本不在清单里**
   * ⇒ **永远搜不出来**。
   *
   * ## 现在的做法
   *
   * 走**后端搜索** `GET /market/search?keyword=`（实测 ~25ms），
   * 结果转成 `Quote` 并**写进静态行情表**（`applyRemoteQuotes`）
   * ⇒ 交易大厅 / 自选页 / 详情页都能拿到这只票。
   *
   * ⚠️ **300ms 防抖** —— 避免每敲一个字打一次接口。
   */
  const [searchList, setSearchList] = useState<Quote[]>([]);
  /** 搜索请求的序号 —— 用来丢弃「过期」的响应 */
  const searchSeq = useRef(0);

  useEffect(() => {
    const kw = keyword.trim();
    if (!kw) {
      /**
       * ⚠️ `react-hooks/set-state-in-effect` —— 空关键词时不要在 effect body 里同步 setState。
       * 改法：把「清空」放进微任务。
       */
      queueMicrotask(() => {
        searchSeq.current += 1;
        setSearchList([]);
      });
      return undefined;
    }
    let alive = true;
    const seq = ++searchSeq.current;
    const timer = setTimeout(() => {
      api.market
        .fetchSearchQuotes(kw, mk, 30)
        .then((list) => {
          if (!alive || seq !== searchSeq.current) return;
          /**
           * ⭐ **写入静态行情表** —— 这样自选页 / 详情页 / 持仓页
           *   也能通过 `findQuote(code)` 拿到这只票。
           */
          if (list.length) applyRemoteQuotes(list);
          setSearchList(list);
        })
        .catch(() => {
          if (!alive || seq !== searchSeq.current) return;
          setSearchList([]);
        });
    }, 300);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [keyword, mk]);

  /** 列表：过滤 + 排序（基于静态行情；行内实时价格由 TradeRow 订阅） */
  const list = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    /**
     * ⚠️ **2026-11-23** —— 有搜索词 ⇒ **用后端搜索结果**。
     *
     * 后端结果**已按当前市场过滤**（`fetchSearchQuotes(kw, mk)` 传了 `mk`）
     * ⇒ 只需再剔除指数。
     */
    const source: Quote[] = kw
      ? searchList.filter((q) => !q.idx && q.mkt === mk)
      : backendCodes.map((code) => ALL_QUOTES[code]).filter((q): q is Quote => !!q);

    const arr = source.map((q) => {
      /**
       * ⚠️ **2026-11-13** —— 涨跌幅优先用**后端 `change`**。
       *   （后端 `prev` 对 CN/HK 不可信，自算会恒为 0）
       */
      const { change, pct } = calcChange(q.p, q.prev, q.change);
      return { code: q.code, q, change, pct };
    });

    arr.sort((a, b) => {
      const v =
        sortKey === 'price'
          ? a.q.p - b.q.p
          : sortKey === 'held'
            ? (heldMap[a.code] ?? 0) - (heldMap[b.code] ?? 0)
            : a.pct - b.pct;
      return asc ? v : -v;
    });
    return arr;
  }, [backendCodes, keyword, searchList, sortKey, asc, heldMap, quotesVersion, mk]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setAsc((v) => !v);
    } else {
      setSortKey(key);
      setAsc(false);
    }
  };

  /**
   * 原型 `组件/功能页/58_交易大厅.html` 的 body 中**没有 `.car` 轮播**
   * （页面结构只有：搜索 `.pk-s` + `.seg` + 资金卡 + 行情列表 + 24px 底部留白）。
   * 规范 0.4.1 #6：原型没有的轮播属于 RN 自行新增，**必须删除**。
   */

  /** `.pk-s` 底色：浅色主题 `#F1F3F7`、暗色 `#18223A` */
  const searchBg = colors.isDark ? '#18223A' : '#F1F3F7';

  /**
   * ⭐⭐⭐ **2026-11-29（P0）—— `FlatList` 的行渲染器**。
   *
   * ⚠️ **必须 `useCallback` 固定引用** —— 否则每次渲染都是新函数
   *    ⇒ `FlatList` 认为 `renderItem` 变了 ⇒ **整表重渲染**。
   *
   * ⚠️ 行内的 `onPress` / `onBuy` / `onSell` 每次渲染都是新函数
   *    ⇒ `memo(TradeRow)` 的浅比较**会失败** ⇒ 仍然全量重渲染！
   *    ⇒ 这里把回调**按 code 缓存**在 `Map` 里 ⇒ 同一行的回调引用稳定
   *    ⇒ `memo` 才真正生效。
   */
  const rowCallbacks = useMemo(() => {
    const map = new Map<
      string,
      { onPress: () => void; onBuy: () => void; onSell: () => void }
    >();
    list.forEach((it) => {
      map.set(it.code, {
        onPress: () => navigation.navigate('Detail', { code: it.code }),
        onBuy: () =>
          guardAccount(() =>
            guardTradePerm(it.q.mkt, () =>
              navigation.navigate('Trade', { code: it.code, side: 'buy' }),
            ),
          ),
        onSell: () =>
          guardAccount(() =>
            guardTradePerm(it.q.mkt, () =>
              navigation.navigate('Trade', { code: it.code, side: 'sell' }),
            ),
          ),
      });
    });
    return map;
  }, [list, navigation, guardAccount, guardTradePerm]);

  const renderRow = useCallback(
    ({ item }: { item: (typeof list)[number] }) => {
      const cb = rowCallbacks.get(item.code);
      return (
        <MemoTradeRow
          code={item.code}
          /**
           * ⚠️ **2026-11-23** —— 传入行情（搜索结果可能不在静态表里）。
           */
          quote={item.q}
          held={heldMap[item.code] ?? 0}
          onPress={cb?.onPress ?? (() => {})}
          onBuy={cb?.onBuy ?? (() => {})}
          onSell={cb?.onSell ?? (() => {})}
        />
      );
    },
    [rowCallbacks, heldMap],
  );

  /**
   * ⭐⭐ **2026-11-29（P0）—— 固定行高**。
   *
   * `.tdh-r` 的行高是**固定**的（`padding:11px 14px` + 单行文字）
   * ⇒ 告诉 `FlatList` 行高 ⇒ **跳过测量** ⇒ 滚动更顺、跳转到指定位置更准。
   */
  const getItemLayout = useCallback(
    (_: unknown, index: number) => ({
      length: ROW_HEIGHT,
      offset: ROW_HEIGHT * index,
      index,
    }),
    [],
  );

  /**
   * ⭐ **2026-11-29** —— 空列表占位（`useMemo` 固定引用）。
   *
   * ⚠️ **2026-11-23** —— 区分「搜索中」与「确实没找到」。
   *   之前只有「未找到匹配的股票」⇒ 后端搜索还在路上时也显示这句
   *   ⇒ 用户以为搜不到（其实只是慢）。
   */
  const emptyComponent = useMemo(
    () => (
      <Text style={[st.emptyText, { color: colors.t3, fontSize: 14 * fontScale }]}>
        {keyword.trim() ? '搜索中…' : '暂无行情数据'}
      </Text>
    ),
    [keyword, colors.t3, fontScale],
  );

  /**
   * ⭐⭐⭐ **2026-12-01 P0 —— 底部「加载更多」提示**。
   *
   * | 状态 | 文案 |
   * |---|---|
   * | 正在加载 | 「加载中…」 |
   * | 还有下一页 | 「上拉加载更多」 |
   * | 全部加载完 | 「已加载全部 N 只」 |
   *
   * ⚠️ `useMemo` 固定引用（内联箭头函数 ⇒ `FlatList` 每次都重渲染）。
   */
  const footer = useMemo(() => {
    if (!list.length) return <View />;
    const text = loadingMoreQuotes
      ? '加载中…'
      : hasMoreQuotes
        ? '上拉加载更多'
        : `已加载全部 ${backendTotal} 只`;
    return (
      <Text
        style={[
          st.footerText,
          { color: colors.t3, fontSize: 12 * fontScale },
        ]}
      >
        {text}
      </Text>
    );
  }, [list.length, loadingMoreQuotes, hasMoreQuotes, backendTotal, colors.t3, fontScale]);

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title="交易大厅" onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={Platform.OS === 'android'}
        keyboardShouldPersistTaps="handled"
      >
        {/* 搜索（原型 `.tdh-top` + `.pk-s`） */}
        <View style={st.top}>
          <View style={[st.searchBox, { backgroundColor: searchBg }]}>
            <Search size={16} color={WEAK} />
            <TextInput
              value={keyword}
              onChangeText={setKeyword}
              placeholder="搜索股票名称 / 代码"
              placeholderTextColor={WEAK}
              style={[st.searchInput, { color: colors.t1, fontSize: 14 * fontScale }]}
              autoCorrect={false}
            />
          </View>
        </View>

        {/* 市场切换（原型 `.seg`） */}
        <SegRow options={MK_OPTIONS} value={mk} onChange={setMk} />

        {/* 资金卡（原型 `.fcard > .tdh-c`） */}
        <View
          style={[
            st.card,
            { backgroundColor: colors.card, boxShadow: cardShadowCss(colors.isDark) },
          ]}
        >
          <View style={st.cashRow}>
            <View style={st.cashCell}>
              <Text style={[st.cashLabel, { fontSize: 11 * fontScale }]}>
                可用资金({cur})
              </Text>
              <Text
                style={[
                  st.cashValue,
                  NUM_TEXT_STYLE,
                  { color: colors.t1, fontSize: 15 * fontScale },
                ]}
              >
                {available.toLocaleString('en-US', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </Text>
            </View>
            <View style={st.cashCell}>
              <Text style={[st.cashLabel, { fontSize: 11 * fontScale }]}>交易方式</Text>
              <Text
                style={[
                  st.cashValue,
                  { color: colors.t1, fontSize: 15 * fontScale },
                ]}
              >
                {tradeModeText(mk)}
              </Text>
            </View>
            <ScalePressable
              onPress={() => guardAccount(() => navigation.navigate('Deposit'))}
              scale={0.94}
              duration={100}
              style={[st.depositBtn, { borderColor: colors.ac }]}
            >
              <Text style={{ color: colors.ac, fontSize: 11.5 * fontScale }}>存入</Text>
            </ScalePressable>
          </View>
        </View>

        {/* 行情列表（原型 `.fcard > .tdh-r`） */}
        {/**
         * ⭐⭐⭐ **2026-11-29（P0）—— 用 `FlatList` 做**虚拟化**。
         *
         * ## 症状
         *
         * 「进入交易大厅会非常非常卡」（用户反馈，2026-11-29）。
         *
         * ## 根因（三个叠加）
         *
         * 1. **5,500+ 行全部挂载** —— 原来用 `ScrollView` + `list.map(...)`
         *    ⇒ **没有虚拟化** ⇒ 一次性创建 **5,500 个** `TradeRow`。
         * 2. **每行一个订阅** —— 每个 `TradeRow` 都跑 `useLiveQuote(code)`
         *    （`useSyncExternalStore`）⇒ **5,500 个订阅者**。
         * 3. **每 5 秒全量重排 + 全量重渲染** —— 行情轮询 tick 一次
         *    ⇒ 全局版本号 +1 ⇒ 5,500 个订阅者同时被唤醒
         *    ⇒ 重新排序 5,500 条 + 重渲染 5,500 行。
         *
         * ## 修法
         *
         * - 换成 `FlatList` ⇒ **只渲染可见区域 + 少量缓冲**
         *   （`initialNumToRender=20` / `maxToRenderPerBatch=12` / `windowSize=5`）
         *   ⇒ 挂载的行数从 **5,500 降到 ~30**。
         * - `TradeRow` 用 `memo` 包裹 ⇒ 价格没变的行不重渲染。
         * - `getItemLayout` 给固定行高 ⇒ 跳过测量，滚动更顺。
         *
         * ⚠️ **表头不放进 `FlatList`** —— 原型的 `.tdh-h` 是**固定表头**
         *    （不随列表滚动）⇒ 留在 `ListHeaderComponent` 之外的
         *    `View` 里，保持与原型一致。
         */}
        <View
          style={[
            st.card,
            st.listCard,
            { backgroundColor: colors.card, boxShadow: cardShadowCss(colors.isDark) },
          ]}
        >
          {/* 表头 `.tdh-r.tdh-h` —— 无上边框 */}
          <View style={st.listHead}>
            <Text style={[st.thText, st.c1, { color: WEAK, fontSize: 11 * fontScale }]}>
              名称/代码
            </Text>
            <ScalePressable
              onPress={() => toggleSort('price')}
              scale={0.94}
              duration={100}
              style={[st.c2, st.thRight]}
            >
              <Text style={[st.thText, st.thRightText, { color: WEAK, fontSize: 11 * fontScale }]}>
                最新价
              </Text>
            </ScalePressable>
            <ScalePressable
              onPress={() => toggleSort('pct')}
              scale={0.94}
              duration={100}
              style={[st.c3, st.thRight]}
            >
              <Text style={[st.thText, st.thRightText, { color: WEAK, fontSize: 11 * fontScale }]}>
                涨跌幅
              </Text>
            </ScalePressable>
            <Text
              style={[
                st.thText,
                st.c4,
                st.thRight,
                st.thRightText,
                { color: WEAK, fontSize: 11 * fontScale },
              ]}
            >
              交易
            </Text>
          </View>

          {/**
           * ⭐⭐⭐ **2026-11-29（P0）—— `FlatList` 虚拟化**。
           *
           * ⚠️ `ListEmptyComponent` 不用内联箭头函数 ⇒ 每次渲染都是新引用
           *    ⇒ `FlatList` 会认为 `data` 变了 ⇒ 重新渲染。
           *    这里用 `useMemo` 固定引用。
           */}
          <FlatList
            data={list}
            keyExtractor={(it) => it.code}
            renderItem={renderRow}
            getItemLayout={getItemLayout}
            initialNumToRender={20}
            maxToRenderPerBatch={12}
            updateCellsBatchingPeriod={60}
            windowSize={5}
            removeClippedSubviews={Platform.OS === 'android'}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={emptyComponent}
            /**
             * ⭐⭐⭐ **2026-12-01 P0 —— 滚动到底自动加载下一页**。
             *
             * `onEndReached` 在距底部 `0.5` 个屏高时触发 ⇒ 提前加载 ⇒ 用户无感知。
             *
             * ⚠️ **`onEndReachedThreshold={0.5}`**（默认 0.2）——
             *    太小会在快速滚动时连续触发多次 ⇒ 被 `busyRef` 挡住（只多发一个请求）。
             */
            onEndReached={() => {
              if (hasMoreQuotes && !loadingMoreQuotes) {
                void loadMoreQuotes();
              }
            }}
            onEndReachedThreshold={0.5}
            /**
             * ⚠️ **列表卡片的圆角裁剪** —— `FlatList` 自带滚动容器，
             *    外层卡片 `borderRadius: 14` + `overflow: 'hidden'`
             *    ⇒ 列表滚动区域被裁在圆角内（与原型一致）。
             */
            style={st.flatList}
            contentContainerStyle={st.flatListContent}
            /**
             * ⭐⭐⭐ **2026-12-01 —— 底部「加载更多」提示**。
             *
             * ⚠️ 用 `useMemo` 固定引用（内联箭头函数会让 `FlatList` 重渲染）。
             */
            ListFooterComponent={footer}
          />
        </View>
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
  /** `.tdh-top{ padding:12px 12px 0 }` */
  top: { paddingHorizontal: 12, paddingTop: 12 },
  /** `.pk-s{ height:38; border-radius:19; padding:0 12px; gap:8px }` */
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 19,
    paddingHorizontal: 12,
    height: 38,
  },
  searchInput: { flex: 1, padding: 0 },

  /** `.fcard{ margin:10px 12px 0; border-radius:14px; overflow:hidden }` */
  card: {
    marginHorizontal: 12,
    marginTop: 10,
    borderRadius: 14,
    overflow: 'hidden',
  },

  /** 资金卡内层 `.tdh-c{ padding:14px }` */
  cashRow: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14 },
  /** `.tdh-c>div{ flex:1 }` */
  cashCell: { flex: 1 },
  /** `.tdh-c small{ display:block; font-size:11px; color:#98A1B2; margin-bottom:3px }` */
  cashLabel: { color: WEAK, marginBottom: 3 },
  /** `.tdh-c b{ font-size:15px }`（`<b>` 默认 bold = 700） */
  /**
   * 原型 body `line-height:1.6` → 15px 文字行高 **24px**（非字体默认 21px）。
   * 这决定了资金卡高度：`.tdh-c` 行高 = max(43, 67, 24) + 28 = **95px**。
   */
  cashValue: { fontWeight: '700', lineHeight: 24 },
  /** `.mini{ padding:3px 10px; border-radius:12px; border:1px solid var(--ac); font-size:11.5px }` */
  depositBtn: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
  },

  /** 列表卡片：内边距由 `.tdh-r` 自身提供 */
  listCard: { paddingHorizontal: 0, paddingVertical: 0 },
  /**
   * ⭐⭐ **2026-11-29（P0）** —— `FlatList` 样式。
   *
   * ⚠️ 列表卡片有 `borderRadius:14` + `overflow:'hidden'`
   * ⇒ `FlatList`（自带滚动容器）必须**自己**限高，
   *    否则会把外层 `ScrollView` 的高度撑开（页面塌陷）。
   */
  flatList: { maxHeight: 520, flexGrow: 0 },
  /** 空列表时给一点高度，避免塌成一条缝 */
  flatListContent: { flexGrow: 1 },
  /** `.tdh-h{ padding:11px 14px; border-top:0 }` */
  listHead: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 11, paddingHorizontal: 14 },

  /** 四列 —— `1.5fr 1fr 1fr 1.05fr` */
  c1: { flex: 1.5 },
  c2: { flex: 1 },
  c3: { flex: 1, alignItems: 'flex-end' },
  c4: { flex: 1.05 },
  /** `.tdh-r>span:not(:first-child){ text-align:right }` */
  thRight: { alignItems: 'flex-end', justifyContent: 'flex-end' },
  /**
   * ⚠️ 原型 `.tdh-r>span:not(:first-child){text-align:right}` 是**继承**给内部元素的
   *    （`b` / `em` / `i` 的 computed text-align 也是 `right`）。
   *    RN 侧必须显式写 `textAlign:'right'` 才能让 computed 值一致。
   */
  thRightText: { textAlign: 'right' },
  /** `.tdh-h{ font-size:11px; color:#98A1B2 }` */
  thText: { fontWeight: '400' },

  /** `.tdh-r{ padding:11px 14px; gap:6px; border-top:1px solid rgba(120,135,165,.1) }` */
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderTopWidth: 1,
  },
  /** `.tdh-r b{ display:block; font-size:14px; font-weight:600; ellipsis }` */
  rName: { fontWeight: '600' },
  /** `.tdh-r small{ display:block; font-size:11px; color:#98A1B2; margin-top:2px }` */
  rCode: { marginTop: 2 },
  rPrice: { fontWeight: '600' },
  /**
   * `.tdh-pc{ min-width:64; padding:4px 0; border-radius:6; text-align:center; 12.5/600; #fff }`
   *
   * ⚠️ 原型 `min-width:64px` 在 grid 列（70.33px 宽）里**不会撑满** ——
   *    `em` 是 inline-block，宽度 = max(64, 内容宽) = 64，**右对齐**于列尾。
   *    RN 侧必须显式 `width:64` + `alignSelf:'flex-end'`，否则会拉满整列。
   */
  rPct: {
    width: 64,
    alignSelf: 'flex-end',
    textAlign: 'center',
    paddingVertical: 4,
    borderRadius: 6,
    fontWeight: '600',
    overflow: 'hidden',
  },
  /** `.tdh-b{ display:flex; justify-content:flex-end; gap:6px }` */
  rBtns: { flexDirection: 'row', justifyContent: 'flex-end', gap: 6 },
  /** `.tdh-b i{ width:30; height:28; border-radius:8; 12.5/600; #fff }` */
  rBtn: {
    width: 30,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rBtnText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '600', textAlign: 'right' },
  emptyText: { textAlign: 'center', paddingVertical: 30 },
  /** ⭐⭐⭐ **2026-12-01 P0** —— 底部「加载更多」提示 */
  footerText: { textAlign: 'center', paddingVertical: 12 },
});
