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
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { NavBar } from '../components/ui';
import { ScalePressable } from '../components/press';
import { useToast } from '../components/toast';
import { useWatchToggle } from '../hooks/useWatchToggle';
import { ALL_QUOTES } from '../data/quotes';
import { fx, fmtPercent } from '../utils/format';
import { isAuditMode } from '../utils/audit';
import * as api from '../api';
import type { ApiNewsItem } from '../api/types';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Rt = RouteProp<RootStackParamList, 'Article'>;

/** 原型正文段落（逐字对齐 `openArticle` 中的三段文案） */
const PARAGRAPHS = [
  '本文为资讯内容。在全球市场波动加剧的背景下，投资者需要更及时、更全面的信息来把握机会。',
  '华盛通为用户提供港股、美股、A股的实时行情、专业资讯与一站式交易服务，助力投资全球。',
  '分析人士认为，短期市场情绪仍受宏观数据与财报季影响，建议投资者关注基本面稳健、现金流充沛的龙头公司，并合理控制仓位。',
];

/** 文末相关个股（原型 `stockRow('00700','add')`） */
const RELATED = '00700';

export function ArticleScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Rt>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, up, down } = useTheme();
  const { showToast } = useToast();

  /**
   * ⚠️ **后端接入** —— 加自选同步后端（`POST /user/watchlist` / `DELETE /user/watchlist/{code}`）。
   */
  const toggleWatch = useWatchToggle();

  const title = route.params?.title ?? '资讯详情';
  const newsId = route.params?.id;
  const q = ALL_QUOTES[RELATED];
  const change = q ? q.p - q.prev : 0;
  const pct = q ? (change / q.prev) * 100 : 0;
  const c = change > 0 ? up : change < 0 ? down : colors.t3;

  /**
   * ⚠️ **后端接入** —— 资讯正文（`GET /news/{id}`）。
   *
   * 后端结构：`{id, title, tag, time, publishAt, content, ...}`，
   * 正文在 `content` 字段（可能是纯文本，含 `\n`）。
   *
   * 没有 `id` 或后端无数据 ⇒ 回退原型静态三段 `PARAGRAPHS`。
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

  /** 正文段落 —— 后端优先 */
  const paragraphs = useMemo(() => {
    const c = remote?.content;
    if (!c) return PARAGRAPHS;
    const list = c
      .split(/\n{1,}/)
      .map((p) => p.trim())
      .filter(Boolean);
    return list.length ? list : PARAGRAPHS;
  }, [remote]);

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
      >
        <Text style={[st.title, { color: colors.t1, fontSize: 22 * fontScale, lineHeight: 33 }]}>
          {remote?.title ?? title}
        </Text>

        <Text style={[st.meta, { color: '#999999', fontSize: 13 * fontScale }]}>
          {remote?.tag ? `${remote.tag} · ` : '华盛资讯 · '}
          {remote?.time ?? '今天'}
        </Text>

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

        {/* 文末相关个股 —— 原型 `stockRow('00700','add')` */}
        {q ? (
          <ScalePressable
            onPress={() => navigation.navigate('Detail', { code: RELATED })}
            scale={0.98}
            duration={120}
            style={st.relatedRow}
          >
            <View style={{ flex: 1 }}>
              <Text style={[st.relatedName, { color: colors.t1, fontSize: 15 * fontScale }]}>
                {q.name}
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
                        q.mkt === 'CN' ? '#F0912C' : q.mkt === 'HK' ? '#E5484D' : '#3E7BF2',
                      fontSize: 10 * fontScale,
                    },
                  ]}
                >
                  {q.exch ?? q.mkt}
                </Text>
                <Text style={{ color: colors.t3, fontSize: 11.5 * fontScale }}>
                  {q.code}
                </Text>
              </View>
            </View>
            <Text style={[st.relatedPrice, { color: colors.t1, fontSize: 15 * fontScale }]}>
              {fx(q.p, q.d)}
            </Text>
            <Text
              style={[
                st.relatedPct,
                { color: c, fontSize: 13 * fontScale, fontVariant: ['tabular-nums'], letterSpacing: 0.2 },
              ]}
            >
              {fmtPercent(pct)}
            </Text>
            <ScalePressable
              onPress={async () => {
                /**
                 * ⚠️ **后端接入** —— 加自选同步后端。
                 */
                const now = await toggleWatch(RELATED);
                showToast(now ? '已加入自选' : '已移出自选');
              }}
              scale={0.9}
              duration={120}
              style={[st.addBtn, { borderColor: colors.ac }]}
            >
              <Text style={{ color: colors.ac, fontSize: 12 * fontScale }}>+</Text>
            </ScalePressable>
          </ScalePressable>
        ) : null}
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
