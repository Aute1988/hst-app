import React, { useState, useMemo, useEffect, useRef } from 'react';
import { View, Text, TextInput, StyleSheet, FlatList } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { FONT_SIZE } from '../theme/tokens';
import { Search as SearchIcon } from '../icons/generated';
import { ALL_QUOTES } from '../data/quotes';
import { useBackendStockCodes, useRemoteWatchlist } from '../hooks/useRemoteData';
import { useQuotesVersion } from '../hooks/useLiveQuotes';
import { useAppStore } from '../store/useAppStore';
import { useWatchToggle } from '../hooks/useWatchToggle';
import { FadePressable, ScalePressable } from '../components/press';
import { StockRow } from '../components/market';
import { isAuditMode } from '../utils/audit';
import * as api from '../api';
import type { ApiSearchItem } from '../api/types';
import type { RootStackParamList } from '../navigation/routes';
type Nav = NativeStackNavigationProp<RootStackParamList>;

/** 市场名 → 标签 */
const MKT_LABEL: Record<string, string> = { CN: 'A股', HK: '港股', US: '美股' };

/**
 * ⚠️ **2026-11-12：静态 `HOT_SEARCH` / `SUGGEST` 已下线** ——
 * 搜索页的「热门搜索」与「猜你想搜」都改为**后端标的清单**驱动
 * （`GET /market/quotes` + `GET /market/search`），
 * 不再展示写死的演示标的（`09992` 泡泡玛特 / `TSLA` 特斯拉 等后端没有的代码）。
 */

export function SearchScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<RouteProp<RootStackParamList, 'Search'>>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale } = useTheme();
  const [keyword, setKeyword] = useState('');

  /**
   * ⚠️ 用户需求 10：从自选页「A股 / 港股 / 美股」进入搜索时，
   *    应带上市场筛选（只显示该市场的股票），标题也显示对应市场；
   *    从「全部」进入则不筛选。
   */
  const market = route.params?.market;

  const watchlist = useAppStore((s) => s.watchlist);
  /**
   * ⚠️ **后端接入** —— 加自选同步后端（`POST /user/watchlist` / `DELETE /user/watchlist/{code}`）。
   * 并拉取后端自选列表来同步本地状态。
   */
  useRemoteWatchlist();
  const toggleWatch = useWatchToggle();

  /**
   * ⚠️ **后端接入** —— 搜索（`GET /market/search?keyword=`）。
   *
   * 后端实测返回真实标的（`600519` 贵州茅台，1453，精度 2）。
   * 后端有结果 ⇒ 用后端；否则回退本地静态模糊匹配。
   *
   * ⚠️ 审计模式跳过远端，避免污染静态基线。
   */
  /**
   * ⚠️ **2026-11-14 P2-4 修复** —— 远程结果**带上它对应的关键词**。
   *
   * ## 原问题：旧结果闪现
   *
   * 旧实现只在**请求返回后**才 `setRemote(...)`，
   *   但防抖是 300ms ⇒ 关键词改成 B 之后，有整整 300ms 显示的是
   *   **上一个关键词 A 的搜索结果** ⇒ 用户以为「搜错了」。
   *
   * ⇒ 现在把 `{ kw, items }` 一起存，
   *   渲染时**只认与当前关键词匹配的那份** ⇒ 关键词一变，旧结果立刻失效。
   */
  const [remote, setRemote] = useState<{ kw: string; items: ApiSearchItem[] }>({
    kw: '',
    items: [],
  });
  useEffect(() => {
    if (isAuditMode()) return;
    const kw = keyword.trim();
    if (!kw) {
      /**
       * ⚠️ `react-hooks/set-state-in-effect` —— 空关键词时**不要**在 effect body 里同步 setState。
       *
       * 改法：把「清空」放进微任务（等价于异步回调），避免级联渲染告警。
       * 语义不变（空搜索 → 无远程结果 → 回退本地模糊匹配）。
       */
      queueMicrotask(() => setRemote({ kw: '', items: [] }));
      return;
    }
    let alive = true;
    /** 300ms 防抖 —— 避免每敲一个字打一次接口 */
    const timer = setTimeout(() => {
      api.market.fetchSearch(kw, market, 30).then(
        (r) => {
          if (alive) setRemote({ kw, items: r ?? [] });
        },
        () => {},
      );
    }, 300);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [keyword, market]);

  /**
   * ⚠️ **2026-11-14 P2-4** —— 只有**当前关键词**对应的远程结果才生效。
   */
  const remoteItems = useMemo(
    () => (remote.kw === keyword.trim() ? remote.items : []),
    [remote, keyword],
  );

  /**
   * ⚠️ **2026-11-14 P2-4 修复** —— 后端结果**也要按市场过滤**。
   *
   * 旧实现 `if (remote.length) return remote.map(...)` ⇒ **直接返回、不做 market 筛选**
   * ⇒ 从「A股」进入搜索页，搜「中」会返回港股 / 美股标的
   *   ⇒ 与页面标题「搜索结果（A股）」自相矛盾。
   *
   * ⇒ 现在统一过滤（后端已按 `market` 传参，这里再兜一层底）。
   */
  const remoteFiltered = useMemo(() => {
    if (!market) return remoteItems;
    return remoteItems.filter((r) => r.mkt === market);
  }, [remoteItems, market]);

  /**
   * ⚠️ **后端接入（2026-11-12）** —— 搜索建议的标的清单**以后端为准**。
   *
   * 之前用静态 `ALL_QUOTES` / `ALL_STOCK_CODES` ⇒ 会搜出后端没有的标的
   * （`09992` 泡泡玛特 / `601899` 紫金矿业 / `AMD` 超威 …）。
   */
  const backendCodes = useBackendStockCodes();
  /** ⚠️ **行情版本号** —— 后端真实价原地覆盖静态表 ⇒ memo 需依赖它 */
  const quotesVersion = useQuotesVersion();

  /** 搜索结果：名称 / 代码 / 拼音首字母模糊匹配 */
  const results = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    /** ⚠️ **后端接入** —— 后端有结果时直接用（已按 market 过滤 + 已匹配当前关键词） */
    if (remoteFiltered.length) return remoteFiltered.map((r) => r.code);
    /**
     * ⚠️ **纯后端（2026-11-12）** —— 标的清单只用后端（`GET /market/quotes`）。
     * 后端清单未就绪 ⇒ 空列表（不显示后端没有的假标的）。
     */
    const universe = backendCodes;
    const base = kw
      ? universe.filter((code) => {
          const q = ALL_QUOTES[code];
          if (!q) return false;
          return (
            q.name.toLowerCase().includes(kw) ||
            q.code.toLowerCase().includes(kw) ||
            q.name.startsWith(kw)
          );
        })
      : market
        ? universe.filter((code) => ALL_QUOTES[code]?.mkt === market)
        : universe.slice(0, 12);
    if (!market) return base;
    return base.filter((code) => ALL_QUOTES[code]?.mkt === market);
  }, [keyword, market, remoteFiltered, backendCodes, quotesVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  /** ⚠️ **后端接入** —— 后端结果的行情覆盖数据 */
  const remoteMap = useMemo(() => {
    const m: Record<string, ApiSearchItem> = {};
    for (const r of remoteFiltered) m[r.code] = r;
    return m;
  }, [remoteFiltered]);

  const showHot = !keyword.trim();

  /**
   * ⚠️ 用户需求 10：点击「添加自选」进入搜索页时**卡很久**
   *    （现象：页面先跳过去、再「修复」回来）。
   *
   * 根因：`TextInput` 的 `autoFocus` 在**二级页滑入动画进行中**就触发聚焦，
   *      浏览器为了让被聚焦的输入框可见会**滚动容器**，
   *      而此时页面还在 `translateX(width)` 偏移中 → 视觉上「跳过去再拉回来」。
   *
   * 修复：与原型一致 —— 原型 `openSearch()` 用 `setTimeout(()=>inp.focus(),320)`
   *      （等滑入动画结束再聚焦）。
   *      这里同样延迟 320ms 手动 `focus()`，并去掉 `autoFocus`。
   */
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  useEffect(() => {
    const t = setTimeout(() => inputRef.current?.focus(), 320);
    return () => clearTimeout(t);
  }, []);

  /**
   * 热门搜索芯片 —— **纯后端**（后端标的清单里按名称取前若干个）。
   */
  const hotList = useMemo(() => {
    const pool = market
      ? backendCodes.filter((c) => ALL_QUOTES[c]?.mkt === market)
      : backendCodes;
    return pool
      .map((c) => ALL_QUOTES[c]?.name)
      .filter((n): n is string => !!n)
      .slice(0, 6);
  }, [market, backendCodes]);

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      {/**
       * 搜索框 —— 原型 `.sbox`
       *
       * ⚠️ 用户需求 4：搜索框**顶部要留够空白**，
       *    否则上机（安卓）实测时搜索框会与手机顶部状态栏 / 刘海**重叠**。
       *
       * ⚠️⚠️ **留白写法必须与其它二级页完全一致**：
       *    其它页是 `<View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>` 包住 `NavBar`，
       *    本页照搬同一个写法（`NavBar` → `.sbox`）。
       *
       *    ⚠️ **不要**额外加 `+8`（用户反馈「顶部有一条跟其他不一样的配色」）：
       *    `insets.top` 在 Web 上 = 0，若再加 8px，这 8px 会露出页面底色
       *    `colors.bg`（灰），在白色搜索框上方形成一条**灰色断层**，
       *    而其它二级页的白色栏是**直接顶到屏幕 0 处**的 ⇒ 两页视觉不一致。
       *
       *    原型 `20261102.html` L291：`.sbox{ padding:8px 12px; background:#fff }`
       *    —— 8px 是 `.sbox` **自身**的上下内边距（已在 `st.sbox` 里），
       *    不是额外的一段外边距。
       */}
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <View style={[st.sbox, { backgroundColor: colors.card }]}>
          <View style={[st.sboxIn, { backgroundColor: colors.tint }]}>
            <SearchIcon size={18} color={colors.t3} />
            <TextInput
              ref={inputRef}
              value={keyword}
              onChangeText={setKeyword}
              placeholder="搜索股票代码 / 名称 / 拼音"
              placeholderTextColor={colors.t3}
              style={[st.input, { color: colors.t1, fontSize: FONT_SIZE.bodyLg * fontScale }]}
              returnKeyType="search"
            />
            {keyword.length > 0 ? (
              <ScalePressable onPress={() => setKeyword('')} hitSlop={8} scale={0.85}>
                <Text style={[st.clear, { color: colors.t3 }]}>✕</Text>
              </ScalePressable>
            ) : null}
          </View>
          <FadePressable onPress={() => navigation.goBack()} hitSlop={8} style={st.ccWrap}>
            <Text style={[st.cc, { color: colors.t2, fontSize: FONT_SIZE.bodyLg * fontScale }]}>取消</Text>
          </FadePressable>
        </View>
      </View>

      {/* 热门搜索 —— 原型 `.hot` */}
      {showHot ? (
        <View style={[st.hot, { backgroundColor: colors.card }]}>
          <Text style={[st.hotTitle, { color: colors.t1, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
            热门搜索
          </Text>
          <View style={st.chips}>
            {hotList.map((h) => (
              <ScalePressable
                key={h}
                onPress={() => setKeyword(h)}
                scale={0.94}
                style={[st.chip, { backgroundColor: colors.tint }]}
              >
                <Text style={{ color: colors.t2, fontSize: FONT_SIZE.body * fontScale }}>{h}</Text>
              </ScalePressable>
            ))}
          </View>
        </View>
      ) : null}

      <FlatList
        data={results}
        keyExtractor={(item) => item}
        style={st.list}
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          results.length > 0 ? (
            <View style={[st.secH, { backgroundColor: colors.card }]}>
              <View style={st.secTitleWrap}>
                <View style={[st.secBar, { backgroundColor: colors.ac }]} />
                <Text style={[st.secTitle, { color: colors.t1, fontSize: FONT_SIZE.title * fontScale }]}>
                  {showHot ? '猜你想搜' : '搜索结果'}
                  {market ? `（${MKT_LABEL[market]}）` : ''}
                </Text>
              </View>
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          <View style={st.empty}>
            <Text style={[st.emptyText, { color: colors.t3, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
              未找到匹配的股票
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const q = ALL_QUOTES[item];
          /** ⚠️ **后端接入** —— 后端结果可能不在静态行情表里 */
          const rm = remoteMap[item];
          if (!q && !rm) return null;
          const watched = watchlist.includes(item);
          /**
           * 原型 `组件/功能页/78_搜索.html` 的搜索结果行复用 `.srow`：
           *   `<div class="srow up" data-k="300750" onclick="openDetail('300750')">
            *     <div class="nm"><b>宁德时代</b><small><span class="mk CN">SZ</span>300750</small></div>
            *     <div class="p num" data-p="300750">388.61</div>
            *     <button class="add " onclick="event.stopPropagation();toggleWatch('300750',this)">+</button>
            *   </div>`
           * —— 注意搜索结果行**没有** `.c` 涨跌幅色块（只有 `.p` 与 `.add` 按钮），
           *    故这里用 `mode="hot"`（不渲染色块），并保留加自选按钮。
           */
          return (
            <StockRow
              code={item}
              mode="hot"
              showAdd
              watched={watched}
              onAddWatch={() => toggleWatch(item)}
              onPress={() => navigation.navigate('Detail', { code: item })}
              /**
               * ⚠️ **后端接入** —— 有后端数据时覆盖名称 / 价格 / 精度 / 市场。
               */
              override={
                rm
                  ? { name: rm.name, p: rm.p, prev: rm.prev, d: rm.d, mkt: rm.mkt }
                  : undefined
              }
            />
          );
        }}
      />
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },

  /* `.sbox` */
  sbox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  sboxIn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 18,
    height: 36,
    paddingHorizontal: 12,
  },
  /**
   * 原型 `styles.css` L15：`input{ font:inherit; border:0; outline:0; background:none }`
   *
   * ⚠️ RN Web 的 `TextInput` 聚焦时，浏览器 UA 默认样式会给一个**黄色 focus 环**
   *    （用户反馈「一点击中间会有一个黄色的框架出来」）→ 必须显式清掉。
   */
  input: { flex: 1, padding: 0, outlineWidth: 0 },
  clear: { fontSize: 14 },
  ccWrap: { paddingHorizontal: 2 },
  cc: {},

  /* `.hot` */
  hot: { paddingHorizontal: 16, paddingVertical: 12 },
  hotTitle: { marginBottom: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
  },

  /* `.sec-h` */
  secH: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 8 },
  secTitleWrap: { flexDirection: 'row', alignItems: 'center' },
  secBar: { width: 3, borderRadius: 2, height: 16, marginRight: 9 },
  secTitle: { fontWeight: '600' },

  /* `.srow` */
  list: { flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  rowName: { flex: 1, minWidth: 0 },
  rowTitle: { fontWeight: '500' },
  rowMeta: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 },
  mkTag: {
    color: '#FFFFFF',
    fontWeight: '600',
    lineHeight: 14,
    paddingHorizontal: 3,
    borderRadius: 2,
    overflow: 'hidden',
  },
  rowCode: { fontVariant: ['tabular-nums'], letterSpacing: 0.2 },
  rowPrice: {
    width: 84,
    textAlign: 'right',
    fontWeight: '600',
  },
  addBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 14,
  },

  empty: { alignItems: 'center', paddingVertical: 60 },
  emptyText: {},
});
