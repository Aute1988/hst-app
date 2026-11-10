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
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Animated, Pressable } from 'react-native';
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
import { EARNINGS_PREVIEW, EARNINGS_LIST } from '../data/earnings';
import {
  FLASH_FILTERS,
  FLASH_ITEMS,
  LIVE_FILTERS,
  LIVE_POOL,
  MT_COLOR,
  initLiveItems,
  liveMatch,
  type LiveFilter,
  type LiveItem,
  type FlashItem,
} from '../data/liveNews';
import { Palette, Search } from '../icons/generated';
import { isAuditMode } from '../utils/audit';
import * as api from '../api';
import type { RootStackParamList } from '../navigation/routes';
import { TABBAR_CONTENT_PADDING } from '../navigation/RootNavigator';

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
/** 市场头条 */
const HEADLINES = [
  '周末读物 | AI时代，104岁的可口可乐，股价为何创新高？',
  'ETF周报 | 三倍做空金矿股ETF飙涨28%！Coreweave债券沦为垃圾债，CORD周内劲升24%',
  '港股周报 | 宁德时代急泻两成！市值蒸发超1万亿元；段永平"放话"继续加仓泡泡玛特',
];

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
};

/** 新闻列表 */
const NEWS: NewsItemData[] = [
  {
    title: '关税博弈VS选战诉求：特朗普将"官宣"大众赴美建厂，为中期选举造势',
    tag: '特朗普媒体科技集团',
    time: '今天 10:00',
    thumb: '政经',
    bg: ['#6FB6F2', '#2D73C7'],
  },
  {
    title: '冲突升级！胡塞武装对沙特发起多次袭击 目标直指能源设施和港口',
    tag: '南方沙特',
    time: '今天 09:04',
    thumb: '中东',
    bg: ['#7d8a6a', '#c26a2a'],
  },
  {
    title: '法国暂逃穆迪"降级关" 财政整顿仍面临政治阻力',
    tag: '穆迪',
    time: '今天 07:00',
    thumb: '欧洲',
    bg: ['#9fb3c8', '#55606e'],
  },
  {
    title: '环球下周看点：AI巨头财报密集揭晓 美联储议息或为利率定调',
    tag: '标普500指数',
    time: '今天 05:51',
    thumb: '美联储',
    bg: ['#3a3f4a', '#7b828f'],
  },
];

/**
 * 美股频道 —— 严格对齐原型 `NEWS.美股`
 * （原型 6 条：存储 / 医药 / 要闻 4 条）
 */
const NEWS_US: NewsItemData[] = [
  {
    title: '市场过度恐慌？野村：存储短缺将延续至2028年，AI资本开支仍在加速',
    tag: 'TR韩国',
    time: '今天 15:03',
    thumb: 'SAMSUNG',
    bg: ['#0B1E5B', '#1C3EA6'],
    down: true,
  },
  {
    title: '安进(AMGN.US)与阿斯利康(AZN.US)联合疗法延长小细胞肺癌患者生存期',
    tag: '安进',
    time: '今天 10:46',
    thumb: '医药',
    bg: ['#FF8A1E', '#E8501A'],
  },
  ...NEWS,
  {
    title: '冲突升级！胡塞武装对沙特发起多次袭击 目标直指能源设施和港口',
    tag: '南方沙特',
    time: '今天 09:04',
    thumb: '中东',
    bg: ['#7d8a6a', '#c26a2a'],
    down: true,
  },
];

/** 港股频道 —— 严格对齐原型 `NEWS.港股` */
const NEWS_HK: NewsItemData[] = [
  {
    title: '华盛早报｜标普重磅调整！将影响3750亿美元资金；SK海力士再创新高',
    tag: '标普500指数',
    time: '9分钟前',
    thumb: '华盛早报',
    bg: ['#F0313A', '#C8161F'],
    top: '置顶 · 独家',
  },
  {
    title: '港股早知道｜多家公司发布盈喜！紫金矿业Q3净利润同比增长超50%',
    tag: '荣昌生物',
    time: '50分钟前',
    thumb: '港股早知道',
    bg: ['#BFE3FA', '#7EC3F2'],
    top: '置顶',
  },
  {
    title: '智通港股通持股解析|10月26日',
    tag: '易方达亚洲精选信息',
    time: '12分钟前',
    thumb: '港股通持股解析',
    bg: ['#0F2A63', '#1E4B9A'],
  },
  {
    title: '中聚投资(01959)存仓市值总计1.93亿港元 公司股东将4850万股转仓',
    tag: '中聚投资',
    time: '21分钟前',
    thumb: '持仓',
    bg: ['#C9B79C', '#7a6a55'],
  },
  {
    title: '万维智能科技(00209)存仓市值总计2852.16万港元 股东将2900万股转仓',
    tag: '万维智能科技',
    time: '22分钟前',
    thumb: '市值',
    bg: ['#c9d7e4', '#6f8aa8'],
  },
  {
    title: 'ALCO HOLDINGS(00328)转仓市值总计1200.38万港元 占比12.6%',
    tag: 'ALCO HOLDINGS',
    time: '26分钟前',
    thumb: '存仓',
    bg: ['#B8A15A', '#5a4a2a'],
  },
];

/** 新股频道 —— 严格对齐原型 `NEWS.新股` */
const NEWS_IPO: NewsItemData[] = [
  {
    title: '本周港股IPO前瞻：3只新股招股，最高超购逾2000倍',
    tag: '香港交易所',
    time: '1小时前',
    thumb: '新股',
    bg: ['#7A5CF5', '#4B2FC9'],
  },
  {
    title: '美股IPO周报：AI芯片设计公司登陆纳斯达克 首日大涨68%',
    tag: '纳斯达克指数',
    time: '3小时前',
    thumb: '新股',
    bg: ['#7A5CF5', '#4B2FC9'],
  },
];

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
          <Text style={[st.newsTime, { color: colors.t3, fontSize: 11.5 * fontScale }]}>{item.time}</Text>
        </View>
      </View>
      <View style={[st.newsThumb, { backgroundColor: item.bg[0] }]}>
        <Text style={[st.newsThumbText, { color: '#FFFFFF', fontSize: 17 * fontScale }]}>
          {item.thumb}
        </Text>
      </View>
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
  const d = new Date(ts);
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
  /** 7×24 快讯列表 */
  const [liveItems, setLiveItems] = useState<LiveItem[]>(() => initLiveItems());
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
  /** 头部公司 Logo 组件 */
  const PreviewLogo = EARNINGS_PREVIEW.logo;

  /** 呼吸圆点（`.lv-on i`） */
  const pulse = usePulse(1200);

  /** 打开资讯详情（原型 `openArticle(title)`） */
  const openArticle = useCallback(
    (title: string, id?: string) => navigation.navigate('Article', { title, id }),
    [navigation],
  );

  const liveIdx = useRef(10);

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
        const hit = (list ?? []).find((r) => r.code === EARNINGS_PREVIEW.code);
        if (hit) {
          setRemindId(hit.id);
          setReminder(!!hit.enabled);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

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
    setRemindBusy(true);
    try {
      if (remindId) {
        await api.user.deleteEarningsReminder(remindId);
        setRemindId(null);
        setReminder(false);
        showToast('已取消提醒');
      } else {
        const r = await api.user.addEarningsReminder(EARNINGS_PREVIEW.code, '', 30);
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
   * ⚠️ **后端接入** —— 7×24 实时快讯（`GET /news/live`）。
   *
   * 后端结构：`{m, imp, t, rel[], ts}`（`m` 是市场标签）。
   *
   * ⚠️ 后端实测当前返回**空数组** ⇒ 回退原型静态 `LIVE_POOL`。
   */
  const [remoteLive, setRemoteLive] = useState<LiveItem[]>([]);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.content
      .fetchLiveNews('全部')
      .then((r) => {
        if (!alive) return;
        setRemoteLive(
          (r ?? []).map((x) => ({
            m: ((LIVE_MKT_TAGS as readonly string[]).includes(x.m)
              ? x.m
              : '宏观') as LiveItem['m'],
            imp: x.imp,
            t: x.t ?? '',
            rel: x.rel,
            ts: x.ts ?? Date.now(),
          })),
        );
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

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
            time: n.time ?? '',
            thumb: n.thumb ?? '',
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

  /** 原型 `setInterval(livePush, 8000)` —— 每 8 秒推送一条新快讯 */
  useEffect(() => {
    const id = setInterval(() => {
      const pool = LIVE_POOL;
      const src = pool[liveIdx.current % pool.length];
      liveIdx.current += 1;
      const item: LiveItem = { ...src, ts: Date.now() };
      setLiveItems((prev) => [item, ...prev].slice(0, 60));
      setNewId(item.ts);
    }, 8000);
    return () => clearInterval(id);
  }, []);

  /** 7×24 列表 —— 后端优先，回退原型静态（本地推送） */
  const filteredLive = useMemo(() => {
    const src = remoteLive.length ? remoteLive : liveItems;
    return src.filter((x) => liveMatch(x, liveFilter));
  }, [liveItems, remoteLive, liveFilter]);

  /** 快讯 —— 后端优先，回退原型静态 */
  const flashSource = remoteFlash.length ? remoteFlash : FLASH_ITEMS;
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
              {(remoteHeadlines.length ? remoteHeadlines.map((h) => h.title) : HEADLINES).map(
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
            <NewsList items={remoteNews.length ? remoteNews : NEWS} onOpen={openArticle} />
          </View>
        )}

        {/* ---------------- 美股频道 ---------------- */}
        {channel === '美股' && <NewsList items={NEWS_US} onOpen={openArticle} />}

        {/* ---------------- 港股频道 ---------------- */}
        {channel === '港股' && <NewsList items={NEWS_HK} onOpen={openArticle} />}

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

            <NewsList items={NEWS_IPO} onOpen={openArticle} />
          </>
        )}

        {/* ---------------- 财报站 ---------------- */}
        {channel === '财报站' && (
          <View style={[st.erp, { backgroundColor: colors.card, boxShadow: cardShadowCss(colors.isDark) }]}>
            <View style={st.erpHead}>
              <View style={[st.erpLogo, { backgroundColor: colors.card, borderColor: colors.line }]}>
                {PreviewLogo ? <PreviewLogo size={22} color={colors.t1} /> : null}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[st.erpName, { color: colors.t1, fontSize: FONT_SIZE.title * fontScale }]}>
                  {EARNINGS_PREVIEW.name}
                </Text>
                <Text style={{ color: colors.t2, fontSize: FONT_SIZE.caption * fontScale }}>
                  {EARNINGS_PREVIEW.when}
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
                  +{EARNINGS_PREVIEW.rev.toFixed(2)}%⬆
                </Text>
              </Text>
              <Text style={{ color: colors.t2, fontSize: 13.5 * fontScale }}>
                预估净利润{' '}
                <Text style={{ color: up, fontWeight: '600' }}>
                  +{EARNINGS_PREVIEW.profit.toFixed(2)}%⬆
                </Text>
              </Text>
            </View>

            <Text style={[st.erpPreview, { color: colors.t1, fontSize: 13.5 * fontScale }]}>
              <Text style={{ color: colors.ac, fontWeight: '700' }}>前瞻 </Text>
              {EARNINGS_PREVIEW.preview}
            </Text>

            <View style={[st.erpMore, { borderTopColor: colors.line }]}>
              {EARNINGS_LIST.slice(1).map((e) => (
                <ScalePressable
                  key={e.code}
                  onPress={() => navigation.navigate('Detail', { code: e.code })}
                  scale={0.98}
                  duration={120}
                  style={st.erpMoreRow}
                >
                  <View style={st.earnLogo}>
                    {e.logo ? (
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
                    <Text style={{ color: up, fontWeight: '600' }}>+{e.rev.toFixed(2)}%⬆</Text>
                    {'\n'}预估净利润{' '}
                    <Text style={{ color: up, fontWeight: '600' }}>+{e.profit.toFixed(2)}%⬆</Text>
                  </Text>
                </ScalePressable>
              ))}
            </View>
          </View>
        )}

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
  },
  newsThumbText: { fontWeight: '900', textAlign: 'center', lineHeight: 20.4 },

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
