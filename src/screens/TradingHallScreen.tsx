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
import React, { useMemo, useState } from 'react';
import { View, Text, ScrollView, TextInput, StyleSheet, Animated } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { NUM_TEXT_STYLE } from '../theme/tokens';
import { cardShadowCss } from '../theme/shadows';
import { NavBar } from '../components/ui';
import { SegRow } from '../components/forms';
import { ScalePressable } from '../components/press';
import { ALL_QUOTES, MARKET_RULES } from '../data/quotes';
import { WALLET, HOLDINGS, type Currency } from '../data/funds';
import { fx, fxOrDash, fmtPercent, calcChange } from '../utils/format';
import { useFlash } from '../hooks/useAnimations';
import { useQuotesVersion, useLiveQuote } from '../hooks/useLiveQuotes';
import { useAccountGuard } from '../hooks/useAccountGuard';
import { useTradePermGuard } from '../hooks/useTradePermGuard';
import { useRemoteMarket } from '../hooks/useRemoteData';
import { Search } from '../icons/generated';
import type { RootStackParamList } from '../navigation/routes';
import type { MarketKey } from '../types/market';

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

function TradeRow({
  code,
  held,
  onPress,
  onBuy,
  onSell,
}: {
  code: string;
  held: number;
  onPress: () => void;
  onBuy: () => void;
  onSell: () => void;
}) {
  const { colors, fontScale, up, down } = useTheme();
  const q = ALL_QUOTES[code];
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

  /** 持股数量 */
  const heldMap = useMemo(() => {
    const map: Record<string, number> = {};
    HOLDINGS.forEach((h) => {
      map[h.code] = (map[h.code] ?? 0) + h.qty;
    });
    return map;
  }, []);

  /**
   * ⚠️ **后端接入** —— 标的清单改为**后端真实返回的股票**。
   *
   * 之前用静态 `STOCKS_BY_MKT[mk]`（含 `mockData.ts` 的 12 只假标的）
   * ⇒ 页面上会出现后端根本没有的「工商银行 / 中信证券 / 格力电器 …」。
   *
   * ⇒ 改为 `useRemoteMarket(mk)` 拉后端行情，标的清单用后端返回的 code。
   *
   * ⚠️ **2026-11-12：纯后端** —— 后端不可用时展示空列表，
   *    不再回退静态表（否则显示的是后端没有的标的 + 静态假价）。
   */
  const { list: backendQuotes } = useRemoteMarket(mk);

  const backendCodes = useMemo(
    () =>
      backendQuotes
        .filter((q) => !q.idx && q.mkt === mk)
        .map((q) => q.code),
    [backendQuotes, mk],
  );
  /** ⚠️ **行情版本号** —— 后端真实价原地覆盖静态表 ⇒ memo 需依赖它 */
  const quotesVersion = useQuotesVersion();

  /** 列表：过滤 + 排序（基于静态行情；行内实时价格由 TradeRow 订阅） */
  const list = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    const arr = backendCodes
      .filter((code) => {
        if (!kw) return true;
        const q = ALL_QUOTES[code];
        if (!q) return false;
        return q.name.toLowerCase().includes(kw) || code.toLowerCase().includes(kw);
      })
      .map((code) => {
        const q = ALL_QUOTES[code];
        /**
         * ⚠️ **2026-11-13** —— 涨跌幅优先用**后端 `change`**。
         *   （后端 `prev` 对 CN/HK 不可信，自算会恒为 0）
         */
        const { change, pct } = calcChange(q.p, q.prev, q.change);
        return { code, q, change, pct };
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
  }, [backendCodes, keyword, sortKey, asc, heldMap, quotesVersion]); // eslint-disable-line react-hooks/exhaustive-deps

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

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title="交易大厅" onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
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

        {/* ---------------- 集合竞价入口（v2.2 新增） ---------------- */}
        <ScalePressable
          onPress={() => navigation.navigate('Auction')}
          scale={0.98}
          duration={120}
          style={[
            st.auctionBar,
            { backgroundColor: colors.card, boxShadow: cardShadowCss(colors.isDark) },
          ]}
        >
          <View style={st.auctionBarText}>
            <Text style={[st.auctionTitle, { color: colors.t1, fontSize: 14 * fontScale }]}>
              集合竞价
            </Text>
            <Text style={[st.auctionSub, { color: WEAK, fontSize: 11.5 * fontScale }]}>
              开盘 / 收盘竞价 · 实时快照 · 竞价委托
            </Text>
          </View>
          <Text style={[st.auctionArrow, { color: colors.t3, fontSize: 18 * fontScale }]}>›</Text>
        </ScalePressable>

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

          {list.map((it) => (
            <TradeRow
              key={it.code}
              code={it.code}
              held={heldMap[it.code] ?? 0}
              onPress={() => navigation.navigate('Detail', { code: it.code })}
              onBuy={() =>
                guardAccount(() =>
                  guardTradePerm(it.q.mkt, () =>
                    navigation.navigate('Trade', { code: it.code, side: 'buy' }),
                  ),
                )
              }
              onSell={() =>
                guardAccount(() =>
                  guardTradePerm(it.q.mkt, () =>
                    navigation.navigate('Trade', { code: it.code, side: 'sell' }),
                  ),
                )
              }
            />
          ))}

          {list.length === 0 && (
            <Text style={[st.emptyText, { color: colors.t3, fontSize: 14 * fontScale }]}>
              未找到匹配的股票
            </Text>
          )}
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

  /** ⚠️ **v2.2 新增** —— 集合竞价入口条 */
  auctionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 12,
    marginTop: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
  },
  auctionBarText: { flex: 1, minWidth: 0 },
  auctionTitle: { fontWeight: '600' },
  auctionSub: { marginTop: 2 },
  auctionArrow: { fontWeight: '300' },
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
});
