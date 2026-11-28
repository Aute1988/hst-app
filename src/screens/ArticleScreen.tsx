/**
 * 资讯详情 —— 对应原型 `index.html` 的 `openArticle(title)`
 *
 * 原型结构：
 *   .nav  { 返回 } 资讯详情
 *   .scroll
 *     h2    22px / line-height 1.5  标题
 *     p     #999 13px               「华盛资讯 · 今天」
 *     p     17px / line-height 1.8  正文段落 × 3
 *     stockRow('00700','add')      文末相关个股（可加自选）
 *
 * 交互：
 *   - 文末个股「+」→ 加入自选并 Toast 提示
 *   - 返回 → goBack
 *
 * ⚠️ 用户需求：资讯详情页**删除右上角「分享」按钮**（及分享面板）。
 */
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { NavBar } from '../components/ui';
import { ScalePressable } from '../components/press';
import { useToast } from '../components/toast';
import { useWatchToggle } from '../hooks/useWatchToggle';
import { useRemoteWatchlist } from '../hooks/useRemoteData';
import { ALL_QUOTES } from '../data/quotes';
import { fx, fxOrDash, fmtPercent, calcChange, normalizeDigits } from '../utils/format';
import { isAuditMode } from '../utils/audit';
import * as api from '../api';
import type { ApiNewsItem } from '../api/types';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Rt = RouteProp<RootStackParamList, 'Article'>;

/**
 * ⚠️ **2026-11-12：静态正文 `PARAGRAPHS` 已移除** ——
 * 正文只来自后端 `GET /news/{id}` 的 `content` 字段。
 * 后端无内容时显示「后端暂未提供正文」，不再展示原型写死的三段通用文案。
 */

export function ArticleScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Rt>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, up, down } = useTheme();
  const { showToast } = useToast();

  /**
   * ⭐ **纯本地自选**（2026-11-16）—— 后端确认「自选不需要接口」。
   */
  useRemoteWatchlist();
  const toggleWatch = useWatchToggle();

  const title = route.params?.title ?? '资讯详情';
  const newsId = route.params?.id;

  /**
   * ⚠️ **后端接入** —— 资讯正文（`GET /news/{id}`）。
   *
   * 后端结构：`{id, title, tag, time, publishAt, content, ...}`，
   * 正文在 `content` 字段。
   *
   * ⚠️ **2026-11-12：纯后端** —— 后端无内容时显示空状态，
   *    不再回退原型写死的三段通用文案。
   */
  const [remote, setRemote] = useState<ApiNewsItem | null>(null);
  useEffect(() => {
    if (isAuditMode() || !newsId) return;
    let alive = true;
    api.content
      .fetchNewsDetail(newsId)
      .then((d) => {
        if (alive) setRemote(d ?? null);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [newsId]);

  /**
   * 正文段落 —— **纯后端**。
   *
   * ⚠️ 后端 `content` 是 HTML 片段（`<p>…</p><p>…</p>`）
   * ⇒ 先剥标签，再按空行切段。
   */
  const paragraphs = useMemo(() => {
    const c = remote?.content;
    if (!c) return [];
    const text = c
      .replace(/<\s*br\s*\/?\s*>/gi, '\n')
      .replace(/<\/\s*(p|div|h[1-6]|li)\s*>/gi, '\n\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"');
    return text
      .split(/\n+/)
      .map((p) => p.trim())
      .filter(Boolean);
  }, [remote]);

  /**
   * 文末相关个股 —— **纯后端**（`GET /news/{id}` 的 `related[]`）。
   *
   * ⚠️ 之前是写死的 `00700` 腾讯（原型 `stockRow('00700','add')`），
   *    与该条资讯实际内容无关。
   * ⇒ 现在按后端返回的关联标的列表渲染；价格/涨跌幅优先用后端 `price` / `changePct`，
   *    后端未给则取实时行情表。
   */
  const relatedRows = useMemo(() => {
    const list = remote?.related ?? [];
    return list.map((r) => {
      const q = ALL_QUOTES[r.code];
      const price =
        typeof r.price === 'number' && r.price > 0
          ? fx(r.price, normalizeDigits(q?.d, 2))
          : q
            ? fxOrDash(q.p, normalizeDigits(q.d, 2))
            : '--';
      const pctNum =
        typeof r.changePct === 'number' && r.changePct !== 0
          ? r.changePct
          : q
            ? calcChange(q.p, q.prev, q.change).pct
            : 0;
      return {
        code: r.code,
        name: r.name ?? q?.name ?? r.code,
        mkt: q?.mkt ?? 'HK',
        exch: q?.exch,
        price,
        pct: fmtPercent(pctNum),
        tone: pctNum > 0 ? up : pctNum < 0 ? down : colors.t3,
      };
    });
  }, [remote, up, down, colors.t3]);

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title="资讯详情" onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={[
          st.content,
          { backgroundColor: colors.card, paddingBottom: insets.bottom + 40 },
        ]}
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={Platform.OS === 'android'}
      >
        <Text style={[st.title, { color: colors.t1, fontSize: 22 * fontScale, lineHeight: 33 }]}>
          {remote?.title ?? title}
        </Text>

        <Text style={[st.meta, { color: '#999999', fontSize: 13 * fontScale }]}>
          {remote?.tag ? `${remote.tag}` : '华盛资讯'}
          {remote?.time && remote.time !== '01-01 08:33' ? ` · ${remote.time}` : ''}
        </Text>

        {paragraphs.length === 0 ? (
          <Text
            style={[
              st.paragraph,
              { color: colors.isDark ? colors.t1 : '#333333', fontSize: 17 * fontScale, lineHeight: 30.6 },
            ]}
          >
            {newsId ? '暂无资讯正文' : '未指定资讯 ID'}
          </Text>
        ) : null}

        {paragraphs.map((p, i) => (
          <Text
            key={i}
            style={[
              st.paragraph,
              { color: colors.isDark ? colors.t1 : '#333333', fontSize: 17 * fontScale, lineHeight: 30.6 },
            ]}
          >
            {p}
          </Text>
        ))}

        {/* 文末相关个股 —— **纯后端**（`GET /news/{id}` 的 `related[]`） */}
        {relatedRows.map((r) => (
          <ScalePressable
            key={r.code}
            onPress={() => navigation.navigate('Detail', { code: r.code })}
            scale={0.98}
            duration={120}
            style={st.relatedRow}
          >
            <View style={{ flex: 1 }}>
              <Text style={[st.relatedName, { color: colors.t1, fontSize: 15 * fontScale }]}>
                {r.name}
              </Text>
              {/**
               * 原型 `stockRow('00700','add')` 的第二行：
               *   `<small><span class="mk HK">HK</span>00700</small>`
               *   `components.css` L116-117：
               *     `.mk{ font-size:10px; line-height:14px; padding:0 3px; border-radius:2px;
               *           color:#fff; background:#E5484D; font-weight:600 }`
               *     `.mk.US{background:#3E7BF2} .mk.CN{background:#F0912C} .mk.HK{background:#E5484D}`
               *
               * ⚠️ 原 RN 侧是**纯灰色文本** `HK00700` → 改为红底白字标签。
               */}
              <View style={st.relatedMeta}>
                <Text
                  style={[
                    st.mkTag,
                    {
                      backgroundColor:
                        r.mkt === 'CN' ? '#F0912C' : r.mkt === 'HK' ? '#E5484D' : '#3E7BF2',
                      fontSize: 10 * fontScale,
                    },
                  ]}
                >
                  {r.exch ?? r.mkt}
                </Text>
                <Text style={{ color: colors.t3, fontSize: 11.5 * fontScale }}>
                  {r.code}
                </Text>
              </View>
            </View>
            <Text style={[st.relatedPrice, { color: colors.t1, fontSize: 15 * fontScale }]}>
              {r.price}
            </Text>
            <Text
              style={[
                st.relatedPct,
                { color: r.tone, fontSize: 13 * fontScale, fontVariant: ['tabular-nums'], letterSpacing: 0.2 },
              ]}
            >
              {r.pct}
            </Text>
            <ScalePressable
              onPress={() => {
                /**
                 * ⭐ **纯本地自选**（2026-11-16）—— 不再请求后端。
                 */
                const now = toggleWatch(r.code);
                showToast(now ? '已加入自选' : '已移出自选');
              }}
              scale={0.9}
              duration={120}
              style={[st.addBtn, { borderColor: colors.ac }]}
            >
              <Text style={{ color: colors.ac, fontSize: 12 * fontScale }}>+</Text>
            </ScalePressable>
          </ScalePressable>
        ))}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
  content: { padding: 18 },
  title: { fontWeight: '700' },
  meta: { marginTop: 10, marginBottom: 18 },
  paragraph: { marginBottom: 14 },
  relatedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 20,
  },
  relatedName: { fontWeight: '600' },
  /** 原型 `.srow .nm small{ display:flex; align-items:center; gap:4px; margin-top:3px }` */
  relatedMeta: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 },
  /** 原型 `.mk` —— 10px / 圆角 2 / 白字 / 600 */
  mkTag: {
    paddingHorizontal: 3,
    lineHeight: 14,
    borderRadius: 2,
    color: '#FFFFFF',
    fontWeight: '600',
    overflow: 'hidden',
  },
  relatedPrice: { fontVariant: ['tabular-nums'], letterSpacing: 0.2 },
  relatedPct: { fontVariant: ['tabular-nums'], letterSpacing: 0.2 },
  addBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 4,
  },
});
