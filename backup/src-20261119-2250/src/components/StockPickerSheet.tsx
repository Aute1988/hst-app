/**
 * 选择股票弹层 —— 对应原型 `组件/弹层/44_选择股票.html`
 *
 * 原型结构：
 *   .sheet h3 > .pk-bk（返回 ‹）+「选择股票」
 *   .pk-s   搜索框（38px 高，19px 圆角，#F1F3F7）
 *   .pk-t   分类切换（全部 / A股 / 港股 / 美股 + 数量）
 *   .pk-l   列表（.frow：名称 + 交易所标签 + 代码 | 最新价 + 涨跌幅）
 *
 * 交互：
 *   - 搜索实时过滤
 *   - 点击分类切换
 *   - 选中项高亮（`.pk-on`，背景 var(--tint)，圆角 10）
 */
import React, { useMemo, useState } from 'react';
import { View, Text, TextInput, ScrollView, StyleSheet, useWindowDimensions } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { FONT_SIZE } from '../theme/tokens';
import { cardShadowCss } from '../theme/shadows';
import { SheetBody } from '../components/sheet';
import { ScalePressable } from '../components/press';
import { Search } from '../icons/generated';
import { ALL_QUOTES } from '../data/quotes';
import { useBackendStockCodes } from '../hooks/useRemoteData';
import { useQuotesVersion } from '../hooks/useLiveQuotes';
import { fx, fxOrDash, fmtPercent, direction, calcChange } from '../utils/format';
import type { MarketKey } from '../types/market';

type PickerTab = 'all' | MarketKey;

const TABS: { label: string; value: PickerTab }[] = [
  { label: '全部', value: 'all' },
  { label: 'A股', value: 'CN' },
  { label: '港股', value: 'HK' },
  { label: '美股', value: 'US' },
];

/** 市场标签底色（原型 `.mk` / `.mk.US` / `.mk.CN` / `.mk.HK`） */
const MK_BG: Record<MarketKey, string> = {
  CN: '#F0912C',
  HK: '#E5484D',
  US: '#3E7BF2',
};

export function StockPickerSheet({
  visible,
  onClose,
  selected,
  onSelect,
  /** 可选市场（融资融券下单仅 A股） */
  allowedMarkets,
  bottomInset,
}: {
  visible: boolean;
  onClose: () => void;
  selected?: string;
  onSelect: (code: string) => void;
  allowedMarkets?: MarketKey[];
  bottomInset?: number;
}) {
  const { colors, fontScale, up, down } = useTheme();
  /**
   * 原型 `components.css` L875：`.pk-l{ max-height:46vh; overflow:auto; margin:0 -4px }`
   * —— 列表区最大高度为视口的 46%，超出后可滚动。
   */
  const { height: windowH } = useWindowDimensions();

  const [tab, setTab] = useState<PickerTab>('all');
  const [keyword, setKeyword] = useState('');

  /** 打开时重置筛选状态（React 官方推荐的「渲染期调整 state」模式） */
  const [lastVisible, setLastVisible] = useState(visible);
  if (visible !== lastVisible) {
    setLastVisible(visible);
    if (visible) {
      setKeyword('');
      setTab('all');
    }
  }

  /** 可选市场 */
  const markets = useMemo(() => {
    if (!allowedMarkets) return TABS;
    return TABS.filter((t) => t.value === 'all' || allowedMarkets.includes(t.value));
  }, [allowedMarkets]);

  /**
   * ⚠️ **后端接入（2026-11-12）** —— 选股器标的清单**以后端为准**。
   *
   * 之前用静态 `ALL_STOCK_CODES` ⇒ 会漏出后端没有的标的
   * （`09992` 泡泡玛特 / `601899` 紫金矿业 / `TSLA` 特斯拉 …）
   * ⇒ 用户能选到**买不了**的票。
   *
   * ⚠️ **纯后端** —— 后端清单未就绪 ⇒ 空列表（不展示买不了的票）。
   */
  const backendCodes = useBackendStockCodes();

  /** 各市场股票数量 */
  const counts = useMemo(() => {
    const codes = backendCodes;
    return {
      all: codes.length,
      CN: codes.filter((c) => ALL_QUOTES[c]?.mkt === 'CN').length,
      HK: codes.filter((c) => ALL_QUOTES[c]?.mkt === 'HK').length,
      US: codes.filter((c) => ALL_QUOTES[c]?.mkt === 'US').length,
    } as Record<PickerTab, number>;
  }, [backendCodes]);

  /** ⚠️ **行情版本号** —— 后端真实价原地覆盖静态表 ⇒ memo 需依赖它 */
  const quotesVersion = useQuotesVersion();

  /** 过滤结果 */
  const list = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    const codes = backendCodes;
    return codes
      .filter((code) => {
        const q = ALL_QUOTES[code];
        if (!q || q.idx) return false;
        if (allowedMarkets && !allowedMarkets.includes(q.mkt)) return false;
        if (tab !== 'all' && q.mkt !== tab) return false;
        if (!kw) return true;
        return q.name.toLowerCase().includes(kw) || q.code.toLowerCase().includes(kw);
      })
      .map((code) => ALL_QUOTES[code]);
  }, [keyword, tab, allowedMarkets, backendCodes, quotesVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <SheetBody title="选择股票" scrollable bottomInset={bottomInset} onBack={onClose}>
      {/* 搜索框 `.pk-s` */}
      <View style={[st.searchWrap, { backgroundColor: colors.isDark ? '#18223A' : '#F1F3F7' }]}>
        <Search size={16} color="#98A1B2" />
        <TextInput
          value={keyword}
          onChangeText={setKeyword}
          placeholder="搜索股票名称 / 代码"
          placeholderTextColor="#A3ABBA"
          autoCapitalize="none"
          autoCorrect={false}
          style={[st.input, { color: colors.t1, fontSize: 14 * fontScale }]}
        />
        {keyword.length > 0 ? (
          <ScalePressable onPress={() => setKeyword('')} scale={0.85} duration={120} hitSlop={8}>
            <Text style={{ color: '#A3ABBA', fontSize: 18 }}>×</Text>
          </ScalePressable>
        ) : null}
      </View>

      {/* 分类切换 `.pk-t` */}
      <View style={[st.tabRow, { backgroundColor: colors.isDark ? '#18223A' : '#F1F3F7' }]}>
        {markets.map((t) => {
          const active = t.value === tab;
          return (
            <ScalePressable
              key={t.value}
              onPress={() => setTab(t.value)}
              scale={0.96}
              duration={120}
              style={[
                st.tabItem,
                active && {
                  backgroundColor: colors.card,
                  /**
                   * ⚠️ **必须用 `boxShadow`** —— legacy `shadow*` + `elevation`
                   *    在 Android 上会渲染成系统黑色阴影（用户实测反馈）。
                   */
                  boxShadow: cardShadowCss(colors.isDark),
                },
              ]}
            >
              <Text
                style={{
                  color: active ? colors.ink : '#677085',
                  fontSize: 13 * fontScale,
                  fontWeight: active ? '600' : '400',
                }}
              >
                {t.label}
                <Text style={{ fontSize: 10 * fontScale, color: active ? colors.ac : '#A3ABBA' }}>
                  {counts[t.value] ?? 0}
                </Text>
              </Text>
            </ScalePressable>
          );
        })}
      </View>

      {/* 列表 `.pk-l` */}
      <ScrollView
        style={[st.list, { maxHeight: windowH * 0.46 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {list.map((q) => {
          /**
           * ⚠️ **2026-11-13** —— 涨跌幅优先用**后端 `change`**。
           *   （后端 `prev` 对 CN/HK 不可信，自算会恒为 0）
           */
          const { change, pct } = calcChange(q.p, q.prev, q.change);
          const dir = direction(change);
          const c = dir === 'up' ? up : dir === 'down' ? down : colors.t3;
          const active = selected === q.code;
          return (
            <ScalePressable
              key={q.code}
              onPress={() => {
                onSelect(q.code);
                onClose();
              }}
              scale={0.99}
              duration={100}
              style={[
                st.row,
                active && {
                  backgroundColor: colors.tint,
                  borderRadius: 10,
                },
              ]}
            >
              <View style={st.nm}>
                <Text style={[st.name, { color: colors.t1, fontSize: 14 * fontScale }]}>{q.name}</Text>
                <View style={st.meta}>
                  <View style={[st.mkTag, { backgroundColor: MK_BG[q.mkt] }]}>
                    <Text style={st.mkTagText}>{q.mkt}</Text>
                  </View>
                  <Text style={{ color: '#98A1B2', fontSize: 11 * fontScale }}>{q.code}</Text>
                </View>
              </View>

              <View style={st.fr}>
                <Text
                  style={[
                    st.price,
                    { color: c, fontSize: 14 * fontScale, fontVariant: ['tabular-nums'], letterSpacing: 0.2 },
                  ]}
                >
                  {fxOrDash(q.p, q.d)}
                </Text>
                <Text
                  style={[
                    st.pct,
                    { color: c, fontSize: 11 * fontScale, fontVariant: ['tabular-nums'], letterSpacing: 0.2 },
                  ]}
                >
                  {fmtPercent(pct)}
                </Text>
              </View>
            </ScalePressable>
          );
        })}

        {list.length === 0 && (
          <View style={st.empty}>
            <Text style={{ color: colors.t3, fontSize: FONT_SIZE.bodyLg * fontScale }}>
              未找到匹配的股票
            </Text>
          </View>
        )}
      </ScrollView>
    </SheetBody>
  );
}

const st = StyleSheet.create({
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 38,
    borderRadius: 19,
    paddingHorizontal: 12,
    marginTop: 10,
  },
  input: { flex: 1, padding: 0, height: 38 },
  tabRow: {
    flexDirection: 'row',
    gap: 2,
    borderRadius: 9,
    padding: 2,
    marginTop: 10,
    marginBottom: 4,
  },
  tabItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingVertical: 6,
    borderRadius: 7,
  },
  /** 原型 L875：`.pk-l{ max-height:46vh; overflow:auto; margin:0 -4px }` —— maxHeight 由 JS 注入 */
  list: { marginTop: 4, marginHorizontal: -4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    paddingHorizontal: 6,
  },
  nm: { flex: 1, minWidth: 0 },
  name: { fontWeight: '500' },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 },
  mkTag: {
    paddingHorizontal: 3,
    borderRadius: 2,
    overflow: 'hidden',
  },
  mkTagText: { color: '#FFFFFF', fontSize: 9, lineHeight: 12, fontWeight: '600' },
  fr: { alignItems: 'flex-end' },
  price: { fontWeight: '500' },
  pct: { marginTop: 2 },
  empty: { alignItems: 'center', paddingVertical: 40 },
});
