/**
 * 资讯页 —— 对应原型
 *   `组件/资讯/20_市场头条.html`   .headline
 *   `组件/资讯/21_新闻条目.html`   .nitem
 *   `组件/资讯/22_财报前瞻卡.html` .erp
 *   `组件/资讯/23_新股中心入口.html`
 *
 * 动效 / 交互（全部对齐原型）：
 *   `.lv-on i`  7×24 实时更新呼吸点   → usePulse
 *   `.lv .it.new` 新快讯滑入 + 背景闪烁 → useSlideInTop
 *   `.podcast.playing:after` 90s 进度 → usePodcastProgress
 *   `.flt span` 筛选芯片按压缩放       → usePressScale
 *   `.headline li` 头条点击            → 跳转文章详情
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Animated, Pressable, Image, Platform } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { FONT_SIZE } from '../theme/tokens';
import { cardShadowCss } from '../theme/shadows';
import { Header, TabBar, HeaderIcon, MailButton, MoreButton } from '../components/ui';
import { useToast } from '../components/toast';
import { usePulse, usePodcastProgress, useSlideInTop } from '../hooks/useAnimations';
import { useRemoteNews } from '../hooks/useRemoteData';
import { ScalePressable } from '../components/press';
import {
  FLASH_FILTERS,
  LIVE_FILTERS,
  MT_COLOR,
  liveMatch,
  type LiveFilter,
  type LiveItem,
  type FlashItem,
} from '../data/liveNews';
import { Palette, Search } from '../icons/generated';
import { isAuditMode } from '../utils/audit';
import { toMs } from '../utils/format';
import * as api from '../api';
import type { RootStackParamList } from '../navigation/routes';
import { TABBAR_CONTENT_PADDING } from '../navigation/RootNavigator';
import { useTabVisible } from '../navigation/tabVisibility';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/**
 * 资讯频道（用户指定：仅保留 要闻 / 美股 / 财报站 / 港股 / 新股）
 *
 * ⚠️ 原型 `index.html` L1312 `N_TABS` 为
 *   `['要闻','7×24','快讯','美股','财报站','港股','新股']`（7 个）。
 * 用户明确要求去掉「7×24」「快讯」，只保留 5 个 —— 这是用户指定的偏离。
 */
const CHANNELS = ['要闻', '财报站', '美股', '港股', '新股'];
/** ⚠️ **后端接入** —— 7×24 市场标签合法值 */
const LIVE_MKT_TAGS = ['A股', '港股', '美股', '宏观'] as const;

/**
 * ⚠️ **后端接入** —— 把财报日历的 `rev` 转成展示值。
 *
 * ⚠️⚠️ **2026-11-29 —— `rev` 语义变了（两种口径都要兼容）**：
 * | 来源 | `rev` 形态 | 展示 |
 * |---|---|---|
 * | 老后端 `/news/earnings-preview` | `"+8.2"`（**增速 %**） | `+8.20%⬆` |
 * | 自建 Yahoo 财报日历 | `"11.46B"`（**营收金额**） | `11.46B` |
 *
 * ⇒ 金额形态**不能**加 `%` / `⬆` ⇒ 必须区分。
 */
function fmtRev(v: string | number | undefined): { text: string; isAmount: boolean } {
  const s = String(v ?? '').trim();
  if (!s) return { text: '—', isAmount: false };
  /** 金额形态：纯数字 + 可选单位后缀（`B` / `M` / `K`） */
  if (/^-?[0-9.]+[BMK]?$/.test(s)) {
    return { text: s, isAmount: true };
  }
  const n = Number(s.replace(/[^0-9.-]/g, ''));
  if (!Number.isFinite(n)) return { text: s, isAmount: false };
  return { text: `${n >= 0 ? '+' : ''}${n.toFixed(2)}%⬆`, isAmount: false };
}

/**
 * 财报列表行（后端 / 静态两种来源的统一结构）。
 *
 * ⚠️ 静态项带 `logo`（图标组件），后端项只有 `logoText`（代码文本）。
 */
type EarningsRow = {
  code: string;
  name: string;
  when: string;
  /**
   * ⚠️⚠️ **2026-11-29** —— `rev` 现在**可能是金额**（`"11.46B"`）而不是百分比。
   * ⇒ 存**原始字符串**，渲染时用 `fmtRev()` 决定要不要加 `%` / `⬆`。
   */
  rev: string;
  logoText?: string;
  logo?: React.ComponentType<{ size?: number; color?: string }>;
};
/** 新闻条目数据（对应原型 `NEWS` 结构） */
export type NewsItemData = {
  title: string;
  tag: string;
  time: string;
  thumb: string;
  bg: [string, string];
  /** 置顶标记（原型 `n.top`） */
  top?: string;
  /** 涨跌（原型 `n.d`：`down` / `up`） */
  down?: boolean;
  /** ⚠️ **后端接入** —— 资讯 ID（`GET /news/{id}` 拉正文） */
  id?: string;
  /**
   * ⚠️ **2026-11-15 用户需求** —— 图片地址（`GET /news/list` 的 `thumbUrl`）。
   *
   * ⇒ **没有图片就不渲染缩略图块**（不显示占位图），文字铺满整行。
   */
  thumbUrl?: string;
};

/**
 * ⚠️ **2026-11-12：静态新闻全部下线** ——
 *   原型里的 `NEWS` / `NEWS_US` / `NEWS_HK` / `NEWS_IPO` 均为**写死的演示文案**，
 *   后端 `GET /news/list?channel=…` 已覆盖「要闻 / 美股 / 港股 / 新股」四个频道。
 *   ⇒ 频道列表一律走 `useRemoteNews(channel)`，后端为空时显示空状态，不再回填假新闻。
 */

/**
 * 新闻条目 —— 对应原型 `.nitem`
 *   `<div class="nitem"><div class="tx"><h5>标题</h5><div class="meta">…</div></div><div class="thumb">…</div></div>`
 */
function NewsItem({
  item,
  onPress,
}: {
  item: NewsItemData;
  onPress: () => void;
}) {  const { colors, fontScale, up, down } = useTheme();
  return (
    <ScalePressable onPress={onPress} scale={0.99} style={[st.newsItem, { backgroundColor: colors.card }]}>
      <View style={st.newsText}>
        <Text
          numberOfLines={2}
          style={[st.newsTitle, { color: colors.t1, fontSize: 15 * fontScale }]}
        >
          {item.title}
        </Text>
        <View style={st.newsMeta}>
          {item.top ? (
            <Text style={[st.newsTop, { color: up, fontSize: 11.5 * fontScale }]}>{item.top}</Text>
          ) : null}
          <View style={[st.newsTag, { backgroundColor: colors.isDark ? '#18223A' : '#F5F5F5' }]}>
            <Text
              numberOfLines={1}
              style={[
                st.newsTagText,
                {
                  /**
                   * 原型 `components.css` L186：`.nitem .meta .st{ background:#f5f5f5; color:#666 }`
                   * 暗夜主题 L450：`:is(..., .nitem .meta .st, ...){ background:#18223A; color:#9AA8C2 }`
                   * ⚠️ 之前用了 `colors.t2`（暗色主题下仍是 `#666666`）→ 几乎看不清，
                   *    改为暗色用 `#9AA8C2`、亮色用 `#666666`。
                   */
                  color: item.down ? down : colors.isDark ? '#9AA8C2' : '#666666',
                  fontSize: 11.5 * fontScale,
                },
              ]}
            >
              {item.tag}
            </Text>
          </View>
          {item.time ? (
            <Text style={[st.newsTime, { color: colors.t3, fontSize: 11.5 * fontScale }]}>{item.time}</Text>
          ) : null}
        </View>
      </View>
      {/**
       * ⚠️ **2026-11-15 用户需求** —— 「要识别有没有图片，没有图片的话
       *    不要显示一个占位图」。
       *
       * ⇒ 有 `thumbUrl` ⇒ 渲染真实图片；
       * ⇒ 无 `thumbUrl` ⇒ **不渲染任何缩略图块**（文字铺满整行）。
       */}
      {item.thumbUrl ? (
        <Image
          source={{ uri: item.thumbUrl }}
          style={[st.newsThumb, { backgroundColor: item.bg[0] }]}
          resizeMode="cover"
        />
      ) : null}
    </ScalePressable>
  );
}

/**
 * 新闻列表 —— 原型 `.nitem` 组成的列表容器
 */
function NewsList({
  items,
  onOpen,
}: {
  items: NewsItemData[];
  onOpen: (title: string, id?: string) => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={[st.newsList, { backgroundColor: colors.card }]}>
      {items.length === 0 ? (
        <View style={st.newsEmpty}>
          <Text style={[st.newsEmptyText, { color: colors.t3 }]}>暂无该频道资讯</Text>
        </View>
      ) : null}
      {items.map((n, i) => (
        <View key={`${n.title}-${i}`}>
          {/* 原型 `.nitem+.nitem:before` —— 相邻条目之间的内缩分隔线 */}
          {i > 0 ? <View style={st.newsSep} /> : null}
          <NewsItem item={n} onPress={() => onOpen(n.title, n.id)} />
        </View>
      ))}
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 单条 7×24 快讯 —— 对应原型 `.lv .it`
 * ------------------------------------------------------------------ */

function LiveRow({ item, isNew }: { item: LiveItem; isNew?: boolean }) {
  const { colors, fontScale, up } = useTheme();
  const enter = useSlideInTop();

  return (
    <Animated.View
      style={[
        st.lvItem,
        { borderLeftColor: colors.line },
        isNew && enter,
      ]}
    >
      <View style={[st.lvDot, { borderColor: item.imp ? up : colors.line, backgroundColor: item.imp ? up : colors.card }]} />
      <View style={st.lvBody}>
        <View style={st.lvTm}>
          <Text style={[st.lvTmText, { color: colors.t3, fontSize: 11.5 * fontScale }]}>
            {hms(item.ts)}
          </Text>
          <Text style={[st.lvMt, { backgroundColor: MT_COLOR[item.m] }]}>{item.m}</Text>
          {item.imp ? (
            <Text style={[st.lvImp, { color: up, borderColor: up }]}>重要</Text>
          ) : null}
        </View>
        <Text
          style={[
            st.lvText,
            { color: item.imp ? up : colors.t1, fontSize: 13.5 * fontScale },
          ]}
        >
          {item.t}
        </Text>
        {item.rel && item.rel.length > 0 ? (
          <View style={st.lvRel}>
            {item.rel.map((r) => (
              <View key={r} style={[st.lvRelItem, { backgroundColor: colors.tint }]}>
                <Text style={[st.lvRelText, { color: colors.t2, fontSize: 11 * fontScale }]}>{r}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>
    </Animated.View>
  );
}

/** 时间格式化 `HH:mm:ss` */
function hms(ts: number): string {
  /** ⚠️ 后端 `GET /news/live` 返回**秒级**时间戳 ⇒ 需归一到毫秒，否则显示 1970 年 */
  const __ms = toMs(ts);
  /** ⚠️ 后端时间戳异常（年份×1000 / 纯年份）⇒ 显示 `--` 而不是 1970 年 */
  if (!__ms) return '--';
  const d = new Date(__ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/* ------------------------------------------------------------------ *
 * 筛选芯片行 —— 对应原型 `.flt`
 * ------------------------------------------------------------------ */

function FilterRow<T extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  style?: object;
}) {
  const { colors, fontScale } = useTheme();
  return (
    <View style={[st.fltRow, style]}>
      {options.map((f) => {
        const active = f === value;
        return (
          <ScalePressable
            key={f}
            onPress={() => onChange(f)}
            scale={0.96}
            duration={100}
            style={[
              st.fltItem,
              {
                backgroundColor: active ? colors.tint : colors.isDark ? '#18223A' : '#F5F5F5',
                borderColor: active ? colors.ac : 'transparent',
              },
            ]}
          >
            <Text
              style={{
                color: active ? colors.ac : colors.t3,
                fontSize: 12.5 * fontScale,
              }}
            >
              {f}
            </Text>
          </ScalePressable>
        );
      })}
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 播客条 —— 对应原型 `.podcast`（播放时底部 90s 进度条）
 * ------------------------------------------------------------------ */

function PodcastBar() {
  const { colors, fontScale } = useTheme();
  const [playing, setPlaying] = useState(false);
  const progress = usePodcastProgress(playing);

  return (
    <ScalePressable
      onPress={() => setPlaying((v) => !v)}
      scale={0.985}
      duration={120}
      style={[st.podcast, { backgroundColor: colors.tint }]}
    >
      <View style={[st.podcastAvatar, { backgroundColor: '#E3262E' }]}>
        <Text style={st.podcastFace}>◕‿◕</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[st.podcastName, { color: colors.t1, fontSize: 14.5 * fontScale }]}>
          華盛分析師丘紫薇
        </Text>
        <Text style={[st.podcastSub, { color: colors.t3, fontSize: 11.5 * fontScale }]}>
          {playing ? '正在播放…' : '一键播放，热点随身听'}
        </Text>
      </View>
      <View style={[st.podcastPlay, { backgroundColor: colors.ac }]}>
        <Text style={st.podcastPlayIcon}>{playing ? '❚❚' : '▶'}</Text>
      </View>
      {playing ? (
        <Animated.View
          style={[
            st.podcastProg,
            { backgroundColor: colors.ac, width: progress },
          ]}
        />      ) : null}
    </ScalePressable>
  );
}

/* ------------------------------------------------------------------ *
 * 主页面
 * ------------------------------------------------------------------ */

export function NewsScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, cycleTheme, up, headerFg } = useTheme();
  const { showToast } = useToast();
  const [channel, setChannel] = useState('要闻');
  /**
   * ⚠️ **后端接入** —— 频道新闻（后端有数据才用，没有保留静态内容）。
   */
  const { items: remoteNews } = useRemoteNews(channel);
  /** 7×24 筛选 */
  const [liveFilter, setLiveFilter] = useState<LiveFilter>('全部');
  /** 快讯筛选 */
  const [flashFilter, setFlashFilter] = useState<string>('所有');
  /** 最新一条的 id（用于 `.new` 动画） */
  const [newId, setNewId] = useState<number | null>(null);
  /** 财报提醒开关 */
  const [reminder, setReminder] = useState(false);
  /**
   * ⚠️ **后端接入（1111 新增）** —— 财报提醒持久化到后端
   * （`GET/POST/DELETE /user/earnings-remind`）。
   *
   * ⚠️ 之前是纯本地 state ⇒ 重启丢失。
   */
  const [remindId, setRemindId] = useState<string | null>(null);
  /** ⚠️ **后端接入** —— 提交中 */
  const [remindBusy, setRemindBusy] = useState(false);
  /**
   * ⚠️ **后端接入（2026-11-12）** —— 财报前瞻 / 财报日历改用后端数据。
   *
   * 之前用静态 `src/data/earnings.ts`（GOOGL 谷歌A / 10-28 盘后 …），
   * 与后端 `GET /news/earnings-preview`（AAPL 苹果 / 11-12 盘后）**完全不符**。
   *
   * 后端结构：
   *   `/news/earnings-preview`  → `{code,name,when,rev,profit,preview,logoText}`
   *   `/news/earnings-calendar` → `{list:[{dayOffset,date,name,code,slot,eps,rev}]}`
   *
   * ⚠️ 后端不可用 ⇒ 回退静态（不至于空白）。
   */
  const [remotePreview, setRemotePreview] = useState<{
    code: string;
    name: string;
    when: string;
    rev: number;
    profit: number;
    preview: string;
    logoText: string;
  } | null>(null);
  const [remoteEarnings, setRemoteEarnings] = useState<
    EarningsRow[]
  >([]);

  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.content.fetchEarningsPreview().then(
      (r) => {
        if (!alive) return;
        if (r) {
          setRemotePreview({
            code: r.code,
            name: r.name,
            when: r.when,
            rev: Number(r.rev) || 0,
            profit: Number(r.profit) || 0,
            preview: r.preview ?? '',
            logoText: r.logoText ?? r.code,
          });
        }
      },
      () => {},
    );
    /**
     * ⚠️ **2026-11-29** —— 财报日历改拉**自建后端**（`MARKET_API_BASE`）
     *   并**同时取 US + HK**（后端现在两个市场都有真实数据）。
     */
    Promise.all([
      api.content.fetchEarningsCalendar('US').catch(() => []),
      api.content.fetchEarningsCalendar('HK').catch(() => []),
    ]).then(([us, hk]) => {
      if (!alive) return;
      const merged = [...(us ?? []), ...(hk ?? [])].sort(
        (a, b) => (a.date ?? '').localeCompare(b.date ?? ''),
      );
      const list = merged.map((e) => ({
        code: e.code,
        name: e.name,
        when: `${e.date?.slice(5) ?? ''} ${e.slot ?? ''}`.trim(),
        rev: String(e.rev ?? ''),
        logoText: e.code,
      }));
      if (list.length) setRemoteEarnings(list);
    });
    return () => {
      alive = false;
    };
  }, []);

  /**
   * ⚠️ **2026-11-12：只用后端财报前瞻** ——
   * 之前后端没返回时回退静态 `EARNINGS_PREVIEW`（假前瞻：GOOGL / 微软）。
   * ⇒ 现在后端没有 ⇒ 整个「财报前瞻」区块不渲染（诚实空状态）。
   */
  const preview = useMemo(() => {
    if (!remotePreview) return null;
    return {
      code: remotePreview.code,
      name: remotePreview.name,
      when: remotePreview.when,
      rev: remotePreview.rev,
      profit: remotePreview.profit,
      preview: remotePreview.preview,
      logoText: remotePreview.logoText,
    };
  }, [remotePreview]);

  /** 实际展示用的财报列表 —— ⚠️ 2026-11-12：只用后端，不再回退静态 `EARNINGS_LIST` */
  const earningsList = useMemo(() => remoteEarnings, [remoteEarnings]);

  /**
   * ⚠️ 2026-11-12：财报前瞻头部**不再用静态 Logo 组件**（原型的「谷歌A」图标）。
   * 后端返回的标的（AAPL / 微软 …）各不相同 ⇒ 一律用 `logoText`（代码文本）。
   */
  /** 呼吸圆点（`.lv-on i`） */
  const pulse = usePulse(1200);

  /** 打开资讯详情（原型 `openArticle(title)`） */
  const openArticle = useCallback(
    (title: string, id?: string) => navigation.navigate('Article', { title, id }),
    [navigation],
  );

  /**
   * ⚠️ **后端接入（1111 新增）** —— 读取已设置的财报提醒。
   *
   * 后端以**标的代码**为键 ⇒ 这里用 `EARNINGS_PREVIEW.code`（`GOOGL`）匹配。
   * ⚠️ 未登录时后端返 `40100` ⇒ 忽略即可（保持静态默认「未开启」）。
   */
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.user
      .fetchEarningsReminders()
      .then((list) => {
        if (!alive) return;
        const hit = (list ?? []).find((r) => r.code === preview?.code);
        if (hit) {
          setRemindId(hit.id);
          setReminder(!!hit.enabled);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [preview?.code]);

  /**
   * 切换财报提醒 —— ⚠️ **后端接入（1111 新增）**。
   *
   * | 当前状态 | 动作 | 接口 |
   * |---|---|---|
   * | 未设置 | 设置提醒 | `POST /user/earnings-remind` |
   * | 已设置 | 取消提醒 | `DELETE /user/earnings-remind/{rid}` |
   */
  const toggleReminder = async () => {
    if (remindBusy) return;
    if (!preview) return;
    setRemindBusy(true);
    try {
      if (remindId) {
        await api.user.deleteEarningsReminder(remindId);
        setRemindId(null);
        setReminder(false);
        showToast('已取消提醒');
      } else {
        const r = await api.user.addEarningsReminder(preview.code, '', 30);
        const id = r?.remind?.id;
        if (id) setRemindId(id);
        setReminder(true);
        showToast('已设置财报提醒');
      }
    } catch (e) {
      const msg = e instanceof api.ApiError ? e.message : '操作失败，请稍后重试';
      showToast(msg);
    } finally {
      setRemindBusy(false);
    }
  };

  /**
   * ⚠️ **2026-11-19** —— 本页是否可见（一级 Tab 常驻挂载 ⇒ 需要知道可见性）。
   */
  const visible = useTabVisible();

  /**
   * ⚠️ **后端接入** —— 7×24 实时快讯（`GET /news/live`）。
   *
   * 后端结构：`{m, imp, t, rel[], ts}`（`m` 是市场标签）。
   *
   * ⚠️ **2026-11-12** —— 改为**每 8 秒轮询后端**（见下方 effect），
   *    不再用本地 `LIVE_POOL` 假快讯池。
   */
  const [remoteLive, setRemoteLive] = useState<LiveItem[]>([]);
  /**
   * ⚠️ **后端接入（2026-11-12）** —— 7×24 快讯改为**每 8 秒轮询后端**。
   *
   * 之前是本地 `LIVE_POOL`（静态假快讯池）每 8 秒推一条 ⇒
   * 页面显示的是**编造的行情快讯**，不是后端真实数据。
   *
   * ⇒ 现在：定时 `GET /news/live?filter=全部`，用后端返回覆盖列表。
   */
  useEffect(() => {
    if (isAuditMode()) return;
    /**
     * ⚠️ **2026-11-19** —— **不可见时不轮询**。
     *
     * 一级 Tab 页现在**常驻挂载**（不卸载）⇒ 隐藏时如果继续 8 秒轮询，
     * 用户看「市场」页时后台仍在打 `/news/live` ⇒ 纯浪费。
     *
     * ⇒ 不可见时**不启动定时器**；切回可见时 effect 重跑 ⇒ 自动恢复。
     */
    if (!visible) return undefined;
    let alive = true;
    const pull = () => {
      api.content
        .fetchLiveNews('全部')
        .then((r) => {
          if (!alive) return;
          const list = (r ?? []).map((x) => ({
            m: ((LIVE_MKT_TAGS as readonly string[]).includes(x.m)
              ? x.m
              : '宏观') as LiveItem['m'],
            imp: x.imp,
            t: x.t ?? '',
            rel: x.rel,
            ts: x.ts ?? Date.now(),
          }));
          if (!list.length) return;
          setRemoteLive(list);
          setNewId(list[0]?.ts ?? null);
        })
        .catch(() => {});
    };
    pull();
    const id = setInterval(pull, 8000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [visible]);

  /**
   * ⚠️ **后端接入** —— 快讯（`GET /news/flash`）。
   *
   * 后端结构：`{tm, m, imp, h, p, rel[]}`。
   *
   * ⚠️ 后端实测当前返回**空数组** ⇒ 回退原型静态 `FLASH_ITEMS`。
   */
  const [remoteFlash, setRemoteFlash] = useState<FlashItem[]>([]);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.content
      .fetchFlash()
      .then((r) => {
        if (!alive) return;
        setRemoteFlash(
          (r ?? []).map((x) => ({
            tm: x.tm ?? '',
            m: (x.m === '美股' ? '美股' : '港股') as FlashItem['m'],
            imp: x.imp,
            h: x.h ?? '',
            p: x.p ?? '',
            rel: x.rel,
          })),
        );
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  /**
   * ⚠️ **后端接入** —— 市场头条（`GET /news/headlines`）。
   *
   * 后端实测当前返回**空数组** ⇒ 回退原型静态头条。
   */
  const [remoteHeadlines, setRemoteHeadlines] = useState<NewsItemData[]>([]);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.content
      .fetchHeadlines()
      .then((r) => {
        if (!alive) return;
        setRemoteHeadlines(
          (r ?? []).map((n) => ({
            id: n.id,
            title: n.title,
            tag: n.tag ?? '',
            /** ⚠️ 2026-11-17：后端脏时间 `01-01 08:33` 直接清空 */
            time: n.time && n.time !== '01-01 08:33' ? n.time : '',
            thumb: n.thumb ?? '',
            thumbUrl: n.thumbUrl ?? '',
            bg: (n.bg?.length ? n.bg : ['#6FB6F2', '#2D73C7']) as [string, string],
            top: n.top,
            down: n.down,
          })),
        );
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  /** 7×24 列表 —— 纯后端数据 */
  const filteredLive = useMemo(() => {
    return remoteLive.filter((x) => liveMatch(x, liveFilter));
  }, [remoteLive, liveFilter]);

  /** 快讯 —— 后端优先，回退原型静态 */
  // ⚠️ 纯后端（2026-11-12）：不再回退静态 FLASH_ITEMS
  const flashSource = remoteFlash;
  const filteredFlash = useMemo(
    () => flashSource.filter((f) => flashFilter === '所有' || f.m === flashFilter),
    [flashSource, flashFilter],
  );

  /** 今日日期 */
  const today = new Date();
  const weekday = '日一二三四五六'[today.getDay()];

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      {/**
       * ⚠️ **不要**在 `Header` 外面再加 `paddingTop: insets.top` ——
       *    留白已由 `Header` 内部的渐变容器承载（渐变铺到屏幕顶边）。
       *    若在外面加，状态栏那一条会露出 `colors.bg`（灰），
       *    在渐变头部上方形成一条**灰色断层**。
       */}
      <Header
        title="资讯"
        subtitle="NEWS · LIVE"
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
          /* 原型 `.hd` 内为 `.hd-top` + `.tabs`（index.html:1029-1030） */
          <TabBar
            tabs={CHANNELS}
            value={channel}
            onChange={setChannel}
            more={
              <MoreButton
                color={headerFg}
                onPress={() => navigation.navigate('ChannelManage', { scope: 'news' })}
              />
            }
          />
        }
      />

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + TABBAR_CONTENT_PADDING }}
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={Platform.OS === 'android'}
      >
        {/* ---------------- 要闻 ---------------- */}
        {channel === '要闻' && (
          /**
           * ⚠️ 原型 `renderNews()` 要闻分支：
           *   `h = '<div style="background:#fff">' + '<div class="headline">…</div>'
           *        + NEWS.要闻.map(newsItem).join('') + '</div>'`
           *
           * ⇒ 「市场头条」与「下面 4 条新闻」在**同一个白色通栏**里，
           *    **没有卡片框**（无圆角 / 无描边 / 无阴影 / 无左右外边距）。
           *    原 RN 侧给两者分别加了 `borderRadius:16 + marginHorizontal:12`，
           *    看起来像两张独立卡片 → 已改为一个通栏容器。
           */
          <View style={{ backgroundColor: colors.card }}>
            {/* 市场头条 —— 原型 `.headline` */}
            <View style={st.headline}>
              <Text style={[st.headlineTitle, { color: colors.t1, fontSize: 14 * fontScale }]}>
                市场<Text style={{ color: colors.ac }}>头</Text>条
              </Text>
              {/* 头条 —— 后端优先，回退原型静态 */}
              {remoteHeadlines.map((h) => h.title).map(
                (h, i) => (
                  <ScalePressable
                    key={i}
                    onPress={() => openArticle(h, remoteHeadlines[i]?.id)}
                    scale={0.98}
                    style={st.headlineItem}
                  >
                    <Text style={[st.headlineIndex, { color: colors.ac, fontSize: 14.5 * fontScale }]}>
                      {i + 1}
                    </Text>
                    <Text
                      style={[
                        st.headlineText,
                        { color: colors.t1, fontSize: 14.5 * fontScale },
                      ]}
                    >
                      {h}
                    </Text>
                  </ScalePressable>
                ),
              )}
            </View>

            {/* 新闻列表 —— 原型 `.nitem`（同一白底通栏，无卡片框） */}
            {/* ⚠️ 纯后端（2026-11-12）：不再回退静态 NEWS */}
            <NewsList items={remoteNews} onOpen={openArticle} />
          </View>
        )}

        {/* ---------------- 美股频道 ---------------- */}
        {channel === '美股' && <NewsList items={remoteNews} onOpen={openArticle} />}

        {/* ---------------- 港股频道 ---------------- */}
        {channel === '港股' && <NewsList items={remoteNews} onOpen={openArticle} />}

        {/* ---------------- 7×24 ---------------- */}
        {channel === '7×24' && (
          <>
            {/* 原型 `.lv-hd` */}
            <View style={[st.lvHd, { backgroundColor: colors.card }]}>
              <Text style={[st.lvHdTitle, { color: colors.t1, fontSize: 15.5 * fontScale }]}>
                7×24小时
                <Text style={[st.lvLive, { backgroundColor: colors.ac }]}>LIVE</Text>
              </Text>
              <View style={st.lvOn}>
                {/**
                 * 原型 `.lv-on i` 用 `animation: lvp 1.2s infinite` 做**光圈扩散**
                 * （`box-shadow: 0 0 0 0 rgba(244,81,30,.5)` → `0 0 0 8px rgba(244,81,30,0)`）。
                 * RN 无法动画 `box-shadow`，故用一层同心光环 View 等价实现：
                 * 外层光环（scale 1→2、opacity .5→0）+ 内层实心圆点（8px）。
                 */}
                <View style={st.lvOnDotWrap}>
                  <Animated.View style={[st.lvOnHalo, { backgroundColor: up }, pulse]} />
                  <View style={[st.lvOnDot, { backgroundColor: up }]} />
                </View>
                <Text style={{ color: up, fontSize: 12.5 * fontScale }}>实时更新中</Text>
              </View>
            </View>

            <FilterRow
              options={LIVE_FILTERS}
              value={liveFilter}
              onChange={setLiveFilter}
              style={{ backgroundColor: colors.card }}
            />

            <Text style={[st.lvDate, { color: colors.t1, fontSize: 13 * fontScale }]}>
              {today.getMonth() + 1}月{today.getDate()}日 星期{weekday}
            </Text>

            <View style={[st.lvList, { backgroundColor: colors.card }]}>
              {filteredLive.length === 0 ? (
                <View style={st.lvEmpty}>
                  <Text style={{ color: colors.t3, fontSize: 13 * fontScale }}>暂无相关快讯</Text>
                </View>
              ) : (
                filteredLive.map((x) => (
                  <LiveRow key={x.ts} item={x} isNew={x.ts === newId} />
                ))
              )}
            </View>
          </>
        )}

        {/* ---------------- 快讯 ---------------- */}
        {channel === '快讯' && (
          <View style={[st.flashWrap, { backgroundColor: colors.card }]}>
            <PodcastBar />
            <FilterRow
              options={FLASH_FILTERS}
              value={flashFilter}
              onChange={setFlashFilter}
            />
            {filteredFlash.map((f) => (
              <ScalePressable
                key={f.tm}
                onPress={() => openArticle(f.h)}
                scale={0.99}
                style={[st.flashItem, { borderBottomColor: colors.line }]}
              >
                <View style={st.flashHead}>
                  <Text style={[st.flashTm, { color: colors.t3, fontSize: 12 * fontScale }]}>{f.tm}</Text>
                  <Text style={[st.lvMt, { backgroundColor: MT_COLOR[f.m] }]}>{f.m}</Text>
                  {f.imp ? (
                    <Text style={[st.lvImp, { color: up, borderColor: up }]}>重要</Text>
                  ) : null}
                </View>
                <Text style={[st.flashTitle, { color: f.imp ? up : colors.t1, fontSize: 15 * fontScale }]}>
                  {f.h}
                </Text>
                <Text style={[st.flashBody, { color: colors.t2, fontSize: 13.5 * fontScale }]}>{f.p}</Text>
                {f.rel ? (
                  <View style={st.lvRel}>
                    {f.rel.map((r) => (
                      <View key={r} style={[st.lvRelItem, { backgroundColor: colors.tint }]}>
                        <Text style={[st.lvRelText, { color: colors.t2, fontSize: 11 * fontScale }]}>{r}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
              </ScalePressable>
            ))}
          </View>
        )}

        {/* ---------------- 新股 —— 原型 `.ipo-ent` + `NEWS.新股` ---------------- */}
        {channel === '新股' && (
          <>
            {/**
             * 规范 14 章 #28：原型 `.ipo-ent` **无按压反馈**，
             * 故此处用普通 `Pressable`（不缩放）。
             */}
            <Pressable
              onPress={() => navigation.navigate('Ipo')}
              style={[
                st.ipoEntWrap,
                {
                  /**
                   * 原型 `components.css` L991：
                   *   `.ipo-ent{ margin:10px 12px; padding:14px 16px; border-radius:14px;
                   *              color:#fff; background:var(--grid),var(--hero);
                   *              box-shadow:0 8px 18px -8px var(--glow) }`
                   * L994（白色主题）：
                   *   `#app[data-theme=white] .ipo-ent{ color:#1B1F2A; border:1px solid #EEF1F6 }`
                   *   `#app[data-theme=white] .ipo-ent span{ background:var(--ac); color:#fff }`
                   */
                  backgroundColor: colors.heroIsLight ? colors.card : undefined,
                  borderWidth: colors.heroIsLight ? 1 : 0,
                  borderColor: '#EEF1F6',
                },
              ]}
            >
              <LinearGradient
                colors={
                  colors.heroIsLight
                    ? [colors.card, colors.card]
                    : ['#0A1F5C', '#1546C8', '#36A8FF']
                }
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={st.ipoEnt}
              >
                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      st.ipoEntTitle,
                      {
                        color: colors.heroIsLight ? colors.t1 : '#FFFFFF',
                        fontSize: 16 * fontScale,
                      },
                    ]}
                  >
                    新股中心
                  </Text>
                  <Text
                    style={[
                      st.ipoEntSub,
                      {
                        color: colors.heroIsLight ? colors.t1 : '#FFFFFF',
                        fontSize: 11.5 * fontScale,
                      },
                    ]}
                  >
                    A股 · 港股 新股一站申购
                  </Text>
                </View>
                {/**
                 * 原型 L993：`.ipo-ent span{ background:#fff; color:#1B1F2A }`
                 * L994（白色主题）：`background:var(--ac); color:#fff`
                 */}
                <View
                  style={[
                    st.ipoEntBtn,
                    {
                      backgroundColor: colors.heroIsLight ? colors.ac : '#FFFFFF',
                    },
                  ]}
                >
                  <Text
                    style={[
                      st.ipoEntBtnText,
                      {
                        color: colors.heroIsLight ? '#FFFFFF' : '#1B1F2A',
                        fontSize: 12 * fontScale,
                      },
                    ]}
                  >
                    去申购 ›
                  </Text>
                </View>
              </LinearGradient>
            </Pressable>

            {/* ⚠️ 2026-11-12：只用后端新股新闻（不再用静态 `NEWS_IPO`） */}
            <NewsList items={remoteNews} onOpen={openArticle} />
          </>
        )}

        {/* ---------------- 财报站 ---------------- */}
        {/**
         * ⚠️ **2026-11-17 修复** —— 之前整个「财报站」区块被 `preview` 卡死：
         *
         * ```tsx
         * {channel === '财报站' && preview ? ( ... ) : null}
         * ```
         *
         * 而 `preview` 来自 `GET /news/earnings-preview` —— 后端该表（`part_earnings`）
         * **没有数据** ⇒ 返回 `[]` ⇒ `preview = null` ⇒ **整块不渲染**。
         *
         * ⇒ 但本频道的**新闻列表**走的是另一条路：`GET /news/list?channel=财报站`
         *   （实测 **total=13**，有真实数据！）—— 却因为整块被 `preview` 挡住而**一条都显示不出来**。
         *
         * ✅ 正确做法：
         *   ① `preview` 有 ⇒ 渲染「财报前瞻大卡 + 财报列表」（原设计）；
         *   ② `preview` 无 ⇒ **仍然渲染新闻列表**（`remoteNews`），
         *      只是不显示前瞻大卡。
         */}
        {channel === '财报站' &&
          (preview ? (
            <View style={[st.erp, { backgroundColor: colors.card, boxShadow: cardShadowCss(colors.isDark) }]}>
              <View style={st.erpHead}>
                <View style={[st.erpLogo, { backgroundColor: colors.card, borderColor: colors.line }]}>
                  <Text style={{ color: colors.t1, fontWeight: '700', fontSize: 11 }}>
                    {preview.logoText}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[st.erpName, { color: colors.t1, fontSize: FONT_SIZE.title * fontScale }]}>
                    {preview.name}
                  </Text>
                  <Text style={{ color: colors.t2, fontSize: FONT_SIZE.caption * fontScale }}>
                    {preview.when}
                  </Text>
                </View>
                <ScalePressable
                  onPress={toggleReminder}
                  scale={0.94}
                  duration={120}
                  style={[
                    st.remind,
                    {
                      backgroundColor: reminder ? colors.tint : 'transparent',
                      borderColor: reminder ? colors.ac : colors.line,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: reminder ? colors.ac : colors.t2,
                      fontSize: FONT_SIZE.body * fontScale,
                    }}
                  >
                    📅 提醒
                  </Text>
                </ScalePressable>
              </View>

              <View style={st.erpKv}>
                <Text style={{ color: colors.t2, fontSize: 13.5 * fontScale }}>
                  预估营收{' '}
                  <Text style={{ color: up, fontWeight: '600' }}>
                    +{preview.rev.toFixed(2)}%⬆
                  </Text>
                </Text>
                <Text style={{ color: colors.t2, fontSize: 13.5 * fontScale }}>
                  预估净利润{' '}
                  <Text style={{ color: up, fontWeight: '600' }}>
                    +{preview.profit.toFixed(2)}%⬆
                  </Text>
                </Text>
              </View>

              <Text style={[st.erpPreview, { color: colors.t1, fontSize: 13.5 * fontScale }]}>
                <Text style={{ color: colors.ac, fontWeight: '700' }}>前瞻 </Text>
                {preview.preview}
              </Text>

              {earningsList.length ? (
                <View style={[st.erpMore, { borderTopColor: colors.line }]}>
                  {earningsList.slice(1).map((e) => (
                    <ScalePressable
                      key={e.code}
                      onPress={() => navigation.navigate('Detail', { code: e.code })}
                      scale={0.98}
                      duration={120}
                      style={st.erpMoreRow}
                    >
                      <View style={st.earnLogo}>
                        {'logo' in e && e.logo ? (
                          <e.logo size={26} color={colors.t1} />
                        ) : (
                          <Text style={{ color: colors.t1, fontWeight: '700', fontSize: 10 }}>
                            {e.logoText}
                          </Text>
                        )}
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: colors.t1, fontSize: 13.5 * fontScale, fontWeight: '500' }}>
                          {e.name}
                        </Text>
                        <Text style={{ color: colors.t2, fontSize: FONT_SIZE.caption * fontScale }}>
                          {e.when}
                        </Text>
                      </View>
                      <Text style={{ color: colors.t2, fontSize: FONT_SIZE.caption * fontScale }}>
                        预估营收{' '}
                        <Text style={{ color: colors.t1, fontWeight: '600' }}>
                          {fmtRev(e.rev).text}
                        </Text>
                      </Text>
                    </ScalePressable>
                  ))}
                </View>
              ) : null}
            </View>
          ) : earningsList.length ? (
            /**
             * ⚠️⚠️ **2026-11-29 新增** —— **没有前瞻卡时的「财报日历列表」兜底**。
             *
             * ## 为什么
             *
             * 原来财报列表**嵌在前瞻大卡里面**
             * ⇒ `preview` 为 `null`（`/news/earnings-preview` 后端无数据）
             * ⇒ **整个列表都不渲染** ⇒ 财报站频道只能看到新闻列表。
             *
             * 而现在**财报日历接口已有真实数据**（Yahoo，187 条）
             * ⇒ 必须**独立渲染**，不能被 `preview` 卡住。
             */
            <View style={[st.erp, { backgroundColor: colors.card, boxShadow: cardShadowCss(colors.isDark) }]}>
              <View style={st.erpHead}>
                <View style={[st.erpLogo, { backgroundColor: colors.card, borderColor: colors.line }]}>
                  <Text style={{ color: colors.t1, fontWeight: '700', fontSize: 11 }}>
                    财报
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[st.erpName, { color: colors.t1, fontSize: FONT_SIZE.title * fontScale }]}>
                    美股财报日历
                  </Text>
                  <Text style={{ color: colors.t2, fontSize: FONT_SIZE.caption * fontScale }}>
                    未来 30 天 · 共 {earningsList.length} 家
                  </Text>
                </View>
                <ScalePressable
                  onPress={() => navigation.navigate('EarningsCalendar')}
                  scale={0.94}
                  duration={120}
                  style={[
                    st.remind,
                    {
                      backgroundColor: 'transparent',
                      borderColor: colors.line,
                    },
                  ]}
                >
                  <Text style={{ color: colors.t2, fontSize: 12 * fontScale }}>全部 ›</Text>
                </ScalePressable>
              </View>

              <View style={[st.erpMore, { borderTopColor: colors.line }]}>
                {earningsList.slice(0, 6).map((e) => (
                  <ScalePressable
                    key={e.code}
                    onPress={() => navigation.navigate('Detail', { code: e.code })}
                    scale={0.98}
                    duration={120}
                    style={st.erpMoreRow}
                  >
                    <View style={st.earnLogo}>
                      <Text style={{ color: colors.t1, fontWeight: '700', fontSize: 10 }}>
                        {e.logoText}
                      </Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: colors.t1, fontSize: 13.5 * fontScale, fontWeight: '500' }}>
                        {e.name}
                      </Text>
                      <Text style={{ color: colors.t2, fontSize: FONT_SIZE.caption * fontScale }}>
                        {e.when}
                      </Text>
                    </View>
                    <Text style={{ color: colors.t2, fontSize: FONT_SIZE.caption * fontScale }}>
                      预估营收{' '}
                      <Text style={{ color: colors.t1, fontWeight: '600' }}>
                        {fmtRev(e.rev).text}
                      </Text>
                    </Text>
                  </ScalePressable>
                ))}
              </View>
            </View>
          ) : null)}

        {/**
         * ⚠️ **没有前瞻大卡时的兜底**（2026-11-17）
         *
         * `preview` 来自 `GET /news/earnings-preview` —— 后端该表（`part_earnings`）无数据
         * ⇒ 返回 `[]` ⇒ `preview = null` ⇒ 前瞻大卡不渲染。
         *
         * ⇒ 但本频道的**新闻列表**走另一条路：`GET /news/list?channel=财报站`
         *   （实测 **total=13**，有真实数据）⇒ 必须显示出来，不能整页空白。
         */}
        {channel === '财报站' && !preview ? (
          <NewsList items={remoteNews} onOpen={openArticle} />
        ) : null}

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

  /* `.headline` */
  /* `.headline` —— 原型 L176 `padding:16px` → 最终态 L502 `padding:14px`；**无卡片框** */
  headline: { padding: 14 },
  /**
   * 原型 `components.css` L528（最终态，覆盖 L170 的 22px/800/italic 与 L495 的 18px）：
   *   `.sec-h b, .lv-hd b, .headline h4{ font-size:14px; font-weight:600; font-style:normal }`
   * 字号在 JSX 内给 14 * fontScale。
   */
  headlineTitle: { fontWeight: '600' },
  headlineItem: { flexDirection: 'row', gap: 10, marginTop: 10 },
  /** 原型 L173：`.headline li i{ font-style:italic; font-weight:800; color:#F45B1E; width:12px }` + L402 `color:var(--ac)!important` */
  headlineIndex: { fontWeight: '800', fontStyle: 'italic', width: 12 },
  headlineText: { flex: 1, lineHeight: 21 },

  /* `.nitem` —— 原型 L182 `background:#fff; border-bottom:1px solid var(--line)`；**无卡片框** */
  newsList: { overflow: 'hidden' },
  newsItem: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 14,
  },
  /** 原型 `.nitem+.nitem:before` —— 相邻条目之间的内缩分隔线 */
  newsSep: {
    position: 'absolute',
    left: 14,
    right: 14,
    top: 0,
    /** 原型 L541：`.nitem+.nitem:before{ ... height:1px; background:rgba(120,135,165,.12) }` */
    height: 1,
    backgroundColor: 'rgba(120,135,165,0.12)',
  },
  /** ⚠️ 2026-11-12：后端频道为空时的诚实空状态 */
  newsEmpty: { paddingVertical: 40, alignItems: 'center', justifyContent: 'center' },
  newsEmptyText: { fontSize: 13 },
  newsText: { flex: 1, justifyContent: 'space-between' },
  newsTitle: { lineHeight: 22.5, fontWeight: '500' },
  newsMeta: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  newsTop: { fontWeight: '600' },
  newsTag: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 2, maxWidth: 150 },
  newsTagText: {},
  newsTime: {},
  newsThumb: {
    width: 118,
    height: 80,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },

  /* `.ipo-ent` */
  ipoEntWrap: { marginHorizontal: 12, marginTop: 10, borderRadius: 14, overflow: 'hidden' },
  ipoEnt: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  ipoEntTitle: { color: '#FFFFFF', fontWeight: '700' },
  ipoEntSub: { color: '#FFFFFF', opacity: 0.85 },
  ipoEntBtn: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 14 },
  ipoEntBtnText: { color: '#FFFFFF', fontWeight: '600' },

  /* `.flt` */
  fltRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingVertical: 6 },
  fltItem: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 3,
    borderWidth: 1,
  },

  /* 7×24 */
  lvHd: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 6,
  },
  lvHdTitle: { fontWeight: '600', flexDirection: 'row', alignItems: 'center', gap: 8 },
  lvLive: {
    fontSize: 11,
    color: '#FFFFFF',
    borderRadius: 3,
    paddingHorizontal: 6,
    paddingVertical: 1,
    overflow: 'hidden',
    fontWeight: '600',
  },
  lvOn: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  /** 光环容器：16×16，用于容纳扩散中的光环（原型的 box-shadow 扩散） */
  lvOnDotWrap: { width: 16, height: 16, alignItems: 'center', justifyContent: 'center' },
  /** 扩散光环（原型 `.lv-on i` 的 box-shadow 0→8px） */
  lvOnHalo: { position: 'absolute', width: 8, height: 8, borderRadius: 4 },
  lvOnDot: { width: 8, height: 8, borderRadius: 4 },
  lvDate: { paddingHorizontal: 16, paddingTop: 10 },
  lvList: { paddingHorizontal: 16, paddingBottom: 20, marginTop: 6 },
  lvItem: {
    position: 'relative',
    paddingLeft: 18,
    paddingVertical: 12,
    borderLeftWidth: 1,
  },
  lvDot: {
    position: 'absolute',
    left: -5,
    top: 17,
    width: 9,
    height: 9,
    borderRadius: 5,
    borderWidth: 2,
  },
  lvBody: {},
  lvTm: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  lvTmText: { fontVariant: ['tabular-nums'], letterSpacing: 0.2 },
  lvMt: {
    fontSize: 11,
    paddingHorizontal: 5,
    borderRadius: 2,
    lineHeight: 16,
    color: '#FFFFFF',
    overflow: 'hidden',
  },
  lvImp: {
    fontSize: 11,
    paddingHorizontal: 4,
    borderRadius: 2,
    borderWidth: 1,
    lineHeight: 14,
    overflow: 'hidden',
  },
  lvText: { marginTop: 6, lineHeight: 23 },
  lvRel: { flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' },
  lvRelItem: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 2 },
  lvRelText: {},
  lvEmpty: { alignItems: 'center', paddingVertical: 40 },

  /* 快讯 */
  flashWrap: { marginHorizontal: 12, marginTop: 12, borderRadius: 16, overflow: 'hidden', paddingBottom: 4 },
  flashItem: { paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1 },
  flashHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flashTm: { fontVariant: ['tabular-nums'], letterSpacing: 0.2 },
  flashTitle: { fontWeight: '500', marginTop: 6, lineHeight: 21 },
  flashBody: { marginTop: 6, lineHeight: 23 },

  /* 播客 */
  podcast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    margin: 12,
    borderRadius: 24,
    padding: 6,
    paddingRight: 8,
    overflow: 'hidden',
  },
  podcastAvatar: { width: 40, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  podcastFace: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  podcastName: { fontWeight: '600' },
  podcastSub: { marginTop: 1 },
  podcastPlay: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  podcastPlayIcon: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  podcastProg: { position: 'absolute', left: 0, bottom: 0, height: 2 },

  ipoEntry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    margin: 16,
    padding: 16,
    borderRadius: 12,
  },
  ipoEntryTitle: { fontWeight: '600' },
  ipoEntrySub: { marginTop: 4 },
  ipoEntryArrow: { fontSize: 22 },
  placeholder: { alignItems: 'center', paddingVertical: 60 },
  placeholderText: {},

  /* `.erp` */
  erp: {
    marginHorizontal: 16,
    marginTop: 12,
    borderRadius: 12,
    padding: 16,
    /**
     * ⚠️ **不要**用 legacy `shadow*` / `elevation` ——
     *    Android 上 `elevation` 会渲染成系统黑色阴影（用户实测反馈）。
     *    阴影由调用方注入 `boxShadow: cardShadowCss(colors.isDark)`。
     */
  },
  erpHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  erpLogo: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  erpName: { fontWeight: '500' },
  remind: {
    marginLeft: 'auto',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 16,
    borderWidth: 1,
  },
  erpKv: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 14, marginBottom: 8 },
  erpPreview: { lineHeight: 22 },
  erpMore: { marginTop: 14, paddingTop: 14, borderTopWidth: 1 },
  erpMoreRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  earnLogo: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#F3F3F3',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
