/**
 * 新股IPO —— 1:1 对应原型 `index.html` 的 **运行期** `F.新股IPO` / `ipoTab` / `ipoSub` / `ipoDo`
 *
 * ⚠️ 权威来源是**运行期**，不是静态快照 `组件/功能页/54_新股IPO·申购.html`。
 * 二者不一致（运行期把「申购/我的」双模式并入 `.seg` 四段式，快照是 `.ipo-ht` + `.ipo-sw`），
 * 以运行期为准（规范 0.2「最终态陷阱」）。
 *
 * 运行期 DOM（实测 `scripts/proto-page.mjs 新股IPO`）：
 *
 * ```html
 * <div class="fhero">
 *   <small>新股日历</small>
 *   <b>港美新股一站认购</b>
 *   <div class="frow3 num">
 *     <div><small>可认购</small>3</div>
 *     <div><small>待上市</small>1</div>
 *     <div><small>我的认购</small><span id="ipoMine">0</span></div>
 *   </div>
 * </div>
 * <div class="seg" id="ipoSeg">可认购 | 待上市 | 已上市 | 我的认购</div>
 * <div id="ipoBody">
 *   <div class="fcard fp">
 *     <div class="ih"><b>星海智能</b><span class="mk HK">HK</span><small>02718</small><em>可认购</em></div>
 *     <div class="kv4 num">
 *       <div><small>招股价</small>32.80</div>
 *       <div><small>每手</small>200股</div>
 *       <div><small>入场费</small>6,626.13</div>
 *       <div><small>截止</small>10-29 12:00</div>
 *     </div>
 *     <button class="fbtn">立即认购</button>
 *   </div>
 * </div>
 * ```
 *
 * 关键实测值（white 主题）：
 * - `.fhero`：`margin:12px 12px 0; padding:16px; radius:16px; border:1px solid #EEF1F6;
 *              box-shadow: 0 1px 2px rgba(16,32,72,.06), 0 4px 12px rgba(16,32,72,.06),
 *              inset 0 1px 0 rgba(255,255,255,.9)`
 * - `.fhero>small`：`font-size:12px; opacity:.75`（**不是** `.ipo-ht>small` 的 13.33px）
 * - `.fhero>b`：`font-size:26px; font-weight:700; margin:4px 0 12px`
 * - `.frow3`：`grid-template-columns:repeat(3,1fr); gap:8px; font-size:13.5px; font-weight:600; letter-spacing:.2px`
 * - `.frow3 small`：`display:block; opacity:.7; font-size:11px; font-weight:400; margin-bottom:2px`
 * - `.seg`：`padding:12px 12px 0; gap:8px`；选中项 `bg:var(--ac); color:#fff; radius:16px;
 *            padding:6px 14px; box-shadow:0 4px 10px var(--glow)`
 * - `.fcard.fp`：`margin:10px 12px 0; padding:14px; radius:14px; background:#fff;
 *                  box-shadow:var(--sh1),var(--hl); overflow:hidden`（**无描边**）
 * - `.ih`：`display:flex; align-items:center; gap:6px`；`b{font-size:15px}`
 * - `.ih .mk`：`font-size:10px; line-height:14px; padding:0 3px; radius:2px; color:#fff;
 *               font-weight:600`；HK `#E5484D` / US `#3E7BF2` / CN `#F0912C`
 * - `.ih small`：`color:#98A1B2; font-size:11px`
 * - `.ih em`：`margin-left:auto; font-style:normal; font-size:11px; color:var(--ac);
 *              background:var(--tint); padding:2px 8px; radius:10px; white-space:nowrap`
 * - `.kv4`：`grid-template-columns:repeat(4,1fr); gap:6px; font-size:13px; font-weight:600;
 *            letter-spacing:.2px; margin:10px 0 4px`
 * - `.kv4 small`：`display:block; font-size:10.5px; color:#98A1B2; font-weight:400; margin-bottom:2px`
 * - `.fbtn`：`display:block; width:100%; height:38px; margin-top:12px; radius:19px;
 *            background:var(--acg); color:#fff; font-size:14px; font-weight:500;
 *            box-shadow:0 6px 14px var(--glow)`
 * - `.kvr`：`display:flex; justify-content:space-between; gap:12px; padding:7px 0; font-size:12.5px`
 * - `.empty`：`text-align:center; padding:44px 0 60px; color:#999; font-size:13.5px`
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { cardShadowCss, glowShadowCss } from '../theme/shadows';
import { NUM_TEXT_STYLE } from '../theme/tokens';
import { NavBar } from '../components/ui';
import { SegRow, FCard, Chip } from '../components/forms';
import { HeroGradient, GridTexture, GradientButton } from '../components/hero';
import { ShiftPressable, ScalePressable } from '../components/press';
import { Sheet } from '../components/sheet';
import { useToast } from '../components/toast';
import { useAccountGuard } from '../hooks/useAccountGuard';
import { useTradePermGuard } from '../hooks/useTradePermGuard';
import { isAuditMode } from '../utils/audit';
import * as api from '../api';
import type { ApiIpoItem, ApiIpoMine } from '../api/types';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Rt = RouteProp<RootStackParamList, 'Ipo'>;

/**
 * 原型 `const IPOS`（`index.html` L1735）—— **照搬写死值**，不做任何推算
 * （规范 0.4.1）。
 *
 * 字段：`n` 名称 / `c` 代码 / `m` 市场 / `p` 招股价 / `lot` 每手股数 / `fee` 入场费 /
 *       `end` 截止 / `list` 上市日 / `x` 超购倍数 / `st` 状态 / `gain` 首日表现
 */
interface ProtoIpo {
  n: string;
  c: string;
  m: 'HK' | 'US' | 'CN';
  p: string;
  lot: number;
  fee: string;
  end: string;
  list: string;
  x: string;
  st: '可认购' | '待上市' | '已上市';
  /**
   * ⚠️ **2026-11-14 实测新增** —— 状态**展示文案**。
   *
   * 后端已上市的新股把首日表现塞在 `status` 里（如 `首日收盘 +32.5`），
   * ⇒ 归类用 `st`（`已上市`），展示用 `stText`（原文案）。
   */
  stText?: string;
  gain?: string;
}

/**
 * ⚠️ **2026-11-12：静态新股列表 `IPOS` 已移除** ——
 * 之前后端 `/ipo/list` 为空时回退这份**假新股清单**。
 * ⇒ 现在新股列表**只来自后端**。
 */

/* ------------------------------------------------------------------ *
 * ⚠️ **2026-11-14 全接口实测修正**
 * ------------------------------------------------------------------ */

/**
 * 超购倍数（`oversub`）→ 展示文案。
 *
 * ⚠️ **后端实测返回的是字符串**（`"850倍"` / `null`），**不是数字**。
 * ⇒ 旧代码 `${i.oversub}倍` 会渲染成「850倍倍」。
 *
 * 兼容三种形态：字符串（带「倍」后缀）/ 裸数字 / `null`。
 */
export function formatOversub(v: string | number | null | undefined): string {
  if (v === null || v === undefined || v === '') return '—';
  const s = String(v).trim();
  if (!s) return '—';
  return s.endsWith('倍') ? s : `${s}倍`;
}

/**
 * 后端 `status` → 前端分组（`可认购` / `待上市` / `已上市`）。
 *
 * ⚠️ **实测（2026-11-14）**：后端已上市的新股返回的是**首日表现文案**
 *   （`首日收盘 +32.5` / `首日收盘 -5.20` / `首日收盘 +18.6`），
 *   而不是 `'已上市'` ⇒ 旧代码按 `i.st === '已上市'` 筛选**永远筛不出来**。
 *
 * 判定顺序：
 *  1. 已是三个标准值之一 ⇒ 原样返回
 *  2. 含「首日」/「已上市」⇒ `已上市`
 *  3. 含「待上」⇒ `待上市`
 *  4. 兜底 `可认购`
 */
export function ipoStatusBucket(status: string): ProtoIpo['st'] {
  const s = (status ?? '').trim();
  if (s === '可认购' || s === '待上市' || s === '已上市') return s;
  if (s.includes('首日') || s.includes('已上市')) return '已上市';
  if (s.includes('待上')) return '待上市';
  return '可认购';
}

/** 原型 `ipoSub` 的认购方式选项 */
const LOTS_OPTIONS = ['1', '2', '5', '10', '20'];

/**
 * ⚠️ 用户需求 6：**新股只能现金申购，融资申购按钮删除**
 * —— 原型 `WAYS = ['现金认购', '融资认购(10倍)']`，
 *    这里只保留「现金认购」，且**不渲染**（单一选项无需让用户选）。
 */
const WAY = '现金认购';

/** 原型 `.mk` 的市场徽标配色（`index.html` L117） */
const MK_COLOR: Record<ProtoIpo['m'], string> = {
  HK: '#E5484D',
  US: '#3E7BF2',
  CN: '#F0912C',
};

/** 我的认购记录（原型 `FS.ipo`，演示用） */
interface MyIpo {
  c: string;
  lots: number;
  way: string;
  res?: string;
  /** ⚠️ **后端接入** —— 标的名称（后端 `GET /ipo/my` 返回）。 */
  n?: string;
  /** ⚠️ **后端接入** —— 认购金额（后端返回）。 */
  amt?: number;
}

/**
 * ⚠️ **2026-11-12：静态认购记录 `MY_IPOS` 已移除** ——
 * 「我的新股」只显示后端 `GET /ipo/my` 的真实记录 + 本次会话新增。
 */

/**
 * 原型 `F.新股IPO` / `ipoMode(m,t)` —— **运行期有两个模式**：
 *   - `申购`：标题「A股 · 港股 新股一站申购」，Hero 右上角 `.ipo-sw` 切换器选中「申购」
 *   - `我的`：标题「我的新股」，Hero 右上角选中「我的」
 *
 * ⚠️ 旧实现把「我的认购」混进了 `.seg` 的第四个 Tab，
 *    且 hero 标题写死「港美新股一站认购」→ 与原型不符（用户需求 18）。
 *
 * 原型 `index.html` L2044-2051：
 * ```js
 * function ipoMode(m,t){
 *   IPOM.m=m;
 *   fill('ipoSw',['申购','我的'].map(x=>`<span class="${x===m?'on':''}" onclick="ipoMode('${x}')">${x}</span>`).join(''));
 *   if(m==='申购'){
 *     fill('ipoTitle','A股 · 港股 新股一站申购');
 *     fill('ipoStat',`<div><small>可认购</small>${n('可认购')}</div>
 *                      <div><small>待上市</small>${n('待上市')}</div>
 *                      <div><small>我的认购</small><span id="ipoMine">${M.length}</span></div>`);
 *     ipoTab(['可认购','待上市','已上市'].includes(t)?t:'可认购')
 *   } else {
 *     fill('ipoTitle','我的新股');
 *     fill('ipoStat',`<div><small>认购总数</small>${M.length}</div>
 *                      <div><small>冻结金额</small>${money(fz)}</div>
 *                      <div><small>中签</small>${win}</div>`);
 *     myTab(t&&['全部','已中签','待中签','未中签'].includes(t)?t:'全部')
 *   }
 * }
 * ```
 */
type IpoMode = '申购' | '我的';
/** 申购模式的 3 个 Tab（原型 `ipoTab`） */
type SubTab = '可认购' | '待上市' | '已上市';
/** 我的模式的 4 个 Tab（原型 `myTab`） */
type MineTab = '全部' | '已中签' | '待中签' | '未中签';

const SUB_TABS: SubTab[] = ['可认购', '待上市', '已上市'];
const MINE_TABS: MineTab[] = ['全部', '已中签', '待中签', '未中签'];

export function IpoScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Rt>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, up, down } = useTheme();
  const { showToast } = useToast();

  /** 受限功能守卫（对应原型 `needAcct()`） */
  const guardAccount = useAccountGuard('account');
  /**
   * ⚠️ 交易权限守卫 —— 用户需求：
   *   **港股 / 美股新股申购需先开通该市场交易权限。**
   */
  const guardTradePerm = useTradePermGuard();

  /**
   * 模式：`申购` / `我的`（原型 `IPOM.m`）。
   * 深链 `?tab=我的认购` / `?tab=mine` → 直接进入「我的」模式。
   */
  const rawTab = (route.params?.tab as string) ?? '';
  const [mode, setMode] = useState<IpoMode>(
    rawTab === '我的认购' || rawTab === 'mine' ? '我的' : '申购',
  );
  const [subTab, setSubTab] = useState<SubTab>('可认购');
  const [mineTab, setMineTab] = useState<MineTab>('全部');

  /** 申购弹层状态 */
  const [subscribing, setSubscribing] = useState<ProtoIpo | null>(null);
  const [lots, setLots] = useState('1');
  /**
   * ⚠️ 用户需求 6：**只能现金申购**
   * —— 认购方式固定为「现金认购」，不再让用户选择（融资申购按钮已删除）。
   */
  const way = WAY;
  /** 认购记录变更计数 —— 用于在 `MY_IPOS`（模块级常量）变更后触发重渲染 */
  const [myTick, setMyTick] = useState(0);

  /**
   * ⚠️ **后端接入** —— 新股列表（`GET /ipo/list`）与我的认购（`GET /ipo/my`）。
   *
   * 后端实测当前**返回空数组**（测试账号无可认购新股）⇒ 保留静态 `IPOS` / `MY_IPOS`，
   * 后端一旦有数据自动生效。
   *
   * ⚠️ 审计模式跳过远端，避免污染静态基线。
   */
  const [remoteIpos, setRemoteIpos] = useState<ApiIpoItem[]>([]);
  const [remoteMine, setRemoteMine] = useState<ApiIpoMine['list']>([]);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.content.fetchIpoList().then(
      (r) => {
        if (alive) setRemoteIpos(r?.list ?? []);
      },
      () => {},
    );
    api.content.fetchMyIpo().then(
      (r) => {
        if (alive) setRemoteMine(r?.list ?? []);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, []);

  /**
   * ⚠️ **后端接入** —— 后端新股 → 前端 `ProtoIpo` 形状映射。
   */
  const ipoList = useMemo<ProtoIpo[]>(() => {
    /**
     * ⚠️ **2026-11-12：只用后端新股** ——
     * 之前后端为空时回退静态 `IPOS`（假新股列表）。
     */
    if (!remoteIpos.length) return [];
    return remoteIpos.map((i) => ({
      n: i.name,
      c: i.code,
      m: i.market === 'HK' ? 'HK' : i.market === 'US' ? 'US' : 'CN',
      p: i.price,
      lot: i.lot,
      fee: i.fee,
      end: i.end,
      list: i.list,
      /**
       * ⚠️ **2026-11-14 实测修正** —— `oversub` 后端返回的是**字符串**
       *   （`"850倍"` / `null`），**不是数字**。
       * ⇒ 旧代码 `${i.oversub}倍` 会渲染成「850倍倍」。
       */
      x: formatOversub(i.oversub),
      /**
       * ⚠️ **2026-11-14 实测修正** —— `status` 除了 `可认购` / `待上市`，
       *   已上市的标的返回的是**首日表现文案**（如 `首日收盘 +32.5`），
       *   而不是 `'已上市'` ⇒ 旧代码按 `i.st === '已上市'` 筛选永远筛不出来。
       */
      st: ipoStatusBucket(i.status),
      /** ⚠️ **2026-11-14 实测** —— 状态徽标展示**后端原文案** */
      stText: i.status,
      gain: i.gain != null ? `${i.gain >= 0 ? '+' : ''}${i.gain.toFixed(2)}%` : undefined,
    }));
  }, [remoteIpos]);

  /**
   * ⚠️ **后端接入** —— 我的认购记录。
   *
   * ⚠️ 原本是模块级**可变**常量 `MY_IPOS`（认购动作直接 `push`），
   *   这里改为组件级 state —— **只用后端 + 本地新增**（不再回退静态 `MY_IPOS`）。
   */
  const [localMy, setLocalMy] = useState<MyIpo[]>([]);

  /**
   * ⚠️ **后端接入** —— 「查询中签」（`GET /ipo/my`）。
   *
   * ⚠️ 之前只是把本地记录的 `res` 改成「未中签」（假查询），
   *   现在改为**重新向后端拉取**中签结果。
   */
  const refreshMyIpo = useCallback(async () => {
    if (isAuditMode()) {
      setLocalMy((prev) => prev.map((x) => (x.res ? x : { ...x, res: '未中签' })));
      setMyTick((t) => t + 1);
      return;
    }
    try {
      const r = await api.content.fetchMyIpo();
      setRemoteMine(r?.list ?? []);
      showToast('中签结果已更新');
    } catch {
      showToast('查询失败，请稍后重试');
    }
  }, [showToast]);

  const myIpos = useMemo(() => {
    if (!remoteMine.length) return localMy;
    return remoteMine.map((m) => ({
      c: m.code,
      n: m.name,
      lots: m.lots,
      way: WAY,
      /** 中签结果（后端 `result` 为 null 表示未中签） */
      res: m.result ?? '未中签',
      amt: m.amount,
    }));
  }, [remoteMine, localMy]);

  /** 当前列表（原型 `ipoTab` / `myTab` 的 `L` 计算） */
  const list = useMemo(() => {
    if (mode === '我的') {
      /**
       * 原型 `myTab`：`M=fsArr('ipo').filter(x=> t==='全部' || ...)`
       *   —— 以「我的认购记录」为基准，再回查 `IPOS` 拿新股信息。
       *   这里保持卡片结构一致（原型 `.fcard.fp`），故以 `IPOS` 为基准反查。
       */
      return ipoList.filter((i) => {
        const m = myIpos.find((x) => x.c === i.c);
        if (!m) return false;
        if (mineTab === '全部') return true;
        if (mineTab === '已中签') return Boolean(m.res) && !/未/.test(m.res ?? '');
        if (mineTab === '待中签') return !m.res;
        return /未/.test(m.res ?? '');
      });
    }
    return ipoList.filter((i) => i.st === subTab);
  }, [mineTab, mode, myTick, subTab, ipoList, myIpos]);

  /** Hero 三格统计（原型 `n(s)` = `IPOS.filter(i=>i.st===s).length`） */
  const stats = useMemo(() => {
    /** 原型「我的」模式：冻结金额 = Σ(招股价 × 每手 × 手数)，中签 = 中签且非「未」 */
    const frozen = myIpos.reduce((a, x) => {
      const i = ipoList.find((p) => p.c === x.c);
      return a + (i ? parseFloat(i.p) * i.lot * x.lots : 0);
    }, 0);
    const win = myIpos.filter((x) => x.res && !/未/.test(x.res)).length;
    return {
      可认购: ipoList.filter((i) => i.st === '可认购').length,
      待上市: ipoList.filter((i) => i.st === '待上市').length,
      我的认购: myIpos.length,
      认购总数: myIpos.length,
      冻结金额: frozen.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
      中签: win,
    };
  }, [myTick, ipoList, myIpos]);

  /**
   * 白色主题下 `.fhero` 为浅底深字（`#app[data-theme=white] .fhero{color:#1B1F2A}`）
   *
   * ⚠️ 原型字色是 **`#1B1F2A`**（头部墨色），**不是** body 正文色 `--t1`（`#222`）。
   *    实测运行期 `.fhero` 内文本 computed color = `rgb(27, 31, 42)`。
   */
  const light = colors.heroIsLight;
  const fg = light ? '#1B1F2A' : '#FFFFFF';

  /** 涨跌色（`.cl()` 原型用 `var(--up)` / `var(--down)`） */
  const gainColor = (g: string) => (g.trim().startsWith('-') ? down : up);

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title="新股IPO" onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
      >
        {/* ---------------- `.fhero` ---------------- */}
        <HeroGradient
          style={[
            st.hero,
            {
              /**
               * 白色主题 `#app[data-theme=white] .fhero{ border:1px solid #EEF1F6; box-shadow:var(--sh1),var(--hl) }`
               * 其余主题 `box-shadow:0 10px 24px -8px var(--glow)`（无描边）。
               *
               * ⚠️ 只用 `boxShadow`（不写 legacy `shadow*`，否则 RNW 会追加多余层）。
               */
              borderWidth: light ? 1 : 0,
              borderColor: colors.heroBorder,
              boxShadow: light
                ? cardShadowCss(colors.isDark)
                : glowShadowCss(colors.glow, 10, 24, -8),
            },
          ]}
        >
          {/**
           * `.fhero` 背景 = `var(--grid), var(--hero)`（`index.html` L635）。
           * 白色主题 `--grid` 是黑 3% 网格，其余主题是白 7% 网格。
           */}
          <GridTexture color={light ? '#000000' : '#FFFFFF'} opacity={light ? 0.03 : 0.07} />

          {/**
           * `.ipo-ht` —— 原型 `index.html` L2044：
           *   `<div class="fhero ipo-h"><div class="ipo-ht">
           *      <small>新股中心</small><div class="ipo-sw" id="ipoSw"></div></div>
           *    <b id="ipoTitle"></b><div class="frow3 num" id="ipoStat"></div></div>`
           *
           * ⚠️ 用户需求 18：右上角必须有「申购 / 我的」两个可切换按钮，
           *    点击「我的」进入我的新股页面。
           */}
          <View style={st.ipoHt}>
            {/* `.ipo-ht > small` —— 12px / opacity .75 */}
            <Text
              style={[
                st.heroSmall,
                { color: fg, opacity: 0.75, fontSize: 12 * fontScale, lineHeight: 20 },
              ]}
            >
              新股中心
            </Text>

            {/* `.ipo-sw` —— 原型 `components.css` L983-986 */}
            <View
              style={[
                st.ipoSw,
                {
                  backgroundColor: light ? '#EEF0F4' : 'rgba(0,0,0,0.18)',
                },
              ]}
            >
              {(['申购', '我的'] as IpoMode[]).map((m) => {
                const on = mode === m;
                return (
                  <ScalePressable
                    key={m}
                    onPress={() => setMode(m)}
                    scale={0.96}
                    duration={120}
                    style={[
                      st.ipoSwItem,
                      on && {
                        backgroundColor: light ? colors.ac : '#FFFFFF',
                        opacity: 1,
                        boxShadow: '0 2px 6px rgba(0,0,0,0.18)',
                      },
                    ]}
                  >
                    <Text
                      style={[
                        st.ipoSwText,
                        {
                          color: on ? (light ? '#FFFFFF' : '#1B1F2A') : fg,
                          fontSize: 12.5 * fontScale,
                        },
                      ]}
                    >
                      {m}
                    </Text>
                  </ScalePressable>
                );
              })}
            </View>
          </View>

          {/* `.fhero>b` —— 26px / 700 / margin 4px 0 12px（标题随模式切换） */}
          <Text style={[st.heroTitle, { color: fg, fontSize: 26 * fontScale }]}>
            {mode === '申购' ? 'A股 · 港股 新股一站申购' : '我的新股'}
          </Text>

          {/* `.frow3.num` —— grid 3列 / gap 8px / 13.5px / 600 / letter-spacing .2px */}
          <View style={st.frow3}>
            {(
              mode === '申购'
                ? [
                    { label: '可认购', value: String(stats.可认购) },
                    { label: '待上市', value: String(stats.待上市) },
                    { label: '我的认购', value: String(stats.我的认购) },
                  ]
                : [
                    { label: '认购总数', value: String(stats.认购总数) },
                    { label: '冻结金额', value: stats.冻结金额 },
                    { label: '中签', value: String(stats.中签) },
                  ]
            ).map((it) => (
              <View key={it.label} style={st.frow3Item}>
                {/* `.frow3 small` —— 11px / 400 / opacity .7 / margin-bottom 2px */}
                <Text style={[st.frow3Label, { color: fg, opacity: 0.7, fontSize: 11 * fontScale }]}>
                  {it.label}
                </Text>
                <Text
                  style={[
                    st.frow3Value,
                    { color: fg, fontSize: 13.5 * fontScale, fontWeight: '600' },
                    NUM_TEXT_STYLE,
                  ]}
                >
                  {it.value}
                </Text>
              </View>
            ))}
          </View>
        </HeroGradient>

        {/* ---------------- `.seg` ---------------- */}
        {mode === '申购' ? (
          <SegRow
            options={SUB_TABS.map((t) => ({ label: t, value: t }))}
            value={subTab}
            onChange={setSubTab}
          />
        ) : (
          <SegRow
            options={MINE_TABS.map((t) => ({ label: t, value: t }))}
            value={mineTab}
            onChange={setMineTab}
          />
        )}

        {/* ---------------- `#ipoBody` ---------------- */}
        {list.length === 0 ? (
          /* 原型 `'<div class="empty">暂无数据</div>'` */
          <View style={st.empty}>
            <Text style={{ color: colors.t3, fontSize: 13.5 * fontScale }}>暂无数据</Text>
          </View>
        ) : (
          list.map((ipo) => {
            const mine = myIpos.find((x) => x.c === ipo.c);
            /**
             * 卡片内是否存在 `.kvr` 行（超购倍数 / 首日表现 / 我的认购）。
             *
             * ⚠️ CSS 外边距合并：
             *   `.kv4{ margin:10px 0 4px }` → `.kvr{ padding:7px 0 }`（无 margin）
             *   → 间距 = 4px（kvr 无 margin，只有 kv4 的 4px 生效）。
             *   而 `.kvr` 之后若接 `.fbtn{ margin-top:12px }` → 间距 = 12px。
             *
             * 故：`.kv4` 的 marginBottom 只在「后面没有 .kvr」时归 0（把 12px 让给 .fbtn）。
             */
            const hasKvr =
              ipo.st !== '可认购' || Boolean(ipo.gain) || Boolean(mine);
            return (
              <FCard padded key={ipo.c}>
                {/* `.ih` */}
                <View style={st.ih}>
                  <Text style={[st.ihName, { color: colors.t1, fontSize: 15 * fontScale }]}>{ipo.n}</Text>
                  <Text style={[st.mk, { backgroundColor: MK_COLOR[ipo.m], fontSize: 10 * fontScale }]}>
                    {ipo.m}
                  </Text>
                  <Text style={[st.ihCode, { color: '#98A1B2', fontSize: 11 * fontScale }]}>{ipo.c}</Text>
                  <Text style={[st.ihStatus, { color: colors.ac, backgroundColor: colors.tint, fontSize: 11 * fontScale }]}>
                    {ipo.stText ?? ipo.st}
                  </Text>
                </View>

                {/* `.kv4.num` */}
                <View style={[st.kv4, hasKvr && { marginBottom: 4 }]}>
                  {(
                    [
                      { label: '招股价', value: ipo.p },
                      { label: '每手', value: `${ipo.lot}股` },
                      { label: '入场费', value: ipo.fee },
                      { label: ipo.st === '可认购' ? '截止' : '上市日', value: ipo.st === '可认购' ? ipo.end : ipo.list },
                    ] as const
                  ).map((kv) => (
                    <View key={kv.label} style={st.kv4Item}>
                      <Text style={[st.kv4Label, { color: '#98A1B2', fontSize: 10.5 * fontScale }]}>
                        {kv.label}
                      </Text>
                      <Text
                        style={[
                          st.kv4Value,
                          { color: colors.t1, fontSize: 13 * fontScale, fontWeight: '600' },
                          NUM_TEXT_STYLE,
                        ]}
                      >
                        {kv.value}
                      </Text>
                    </View>
                  ))}
                </View>

                {/* 非「可认购」状态 → `.kvr` 超购倍数 */}
                {ipo.st !== '可认购' ? (
                  <View style={st.kvr}>
                    <Text style={[st.kvrLabel, { color: '#98A1B2', fontSize: 12.5 * fontScale }]}>超购倍数</Text>
                    <Text style={[st.kvrValue, { color: colors.t1, fontSize: 12.5 * fontScale }]}>{ipo.x}</Text>
                  </View>
                ) : null}

                {/* `.kvr` 首日表现 */}
                {ipo.gain ? (
                  <View style={st.kvr}>
                    <Text style={[st.kvrLabel, { color: '#98A1B2', fontSize: 12.5 * fontScale }]}>首日表现</Text>
                    <Text
                      style={[
                        st.kvrValue,
                        { color: gainColor(ipo.gain), fontSize: 12.5 * fontScale },
                        NUM_TEXT_STYLE,
                      ]}
                    >
                      {ipo.gain}
                    </Text>
                  </View>
                ) : null}

                {/* `.kvr` 我的认购 */}
                {mine ? (
                  <View style={st.kvr}>
                    <Text style={[st.kvrLabel, { color: '#98A1B2', fontSize: 12.5 * fontScale }]}>我的认购</Text>
                    <Text style={[st.kvrValue, { color: colors.t1, fontSize: 12.5 * fontScale }]}>
                      {mine.lots}手 · {mine.way} · {mine.res ?? '待公布中签'}
                    </Text>
                  </View>
                ) : null}

                {/* 按钮：我的认购且未公布 → `.fbtn.ghost` 查询中签；可认购 → `.fbtn` 立即认购 */}
                {mine ? (
                  mine.res ? null : (
                  <GradientButton
                    label="查询中签"
                    ghost
                    onPress={() => {
                      /**
                       * ⚠️ **后端接入** —— 重新拉取 `GET /ipo/my` 拿真实中签结果。
                       */
                      refreshMyIpo();
                      setMode('我的');
                    }}
                    style={st.cardBtn}
                  />
                  )
                ) : ipo.st === '可认购' ? (
                  <GradientButton
                    label="立即认购"
                    onPress={() => {
                      /** 原型 `ipoSub(c)` 开头：`if(!needAcct())return;` */
                      guardAccount(() => {
                        /**
                         * ⚠️ 交易权限校验 —— 用户需求：
                         *   **港股 / 美股新股申购需先开通该市场交易权限**
                         *   （说明页第 5 条）。
                         */
                        guardTradePerm(ipo.m, () => {
                          setLots('1');
                          setSubscribing(ipo);
                        });
                      });
                    }}
                    style={st.cardBtn}
                  />
                ) : null}
              </FCard>
            );
          })
        )}
      </ScrollView>

      {/* ---------------- 申购弹层（原型 `ipoSub`） ---------------- */}
      {subscribing ? (
        <Sheet
          visible
          onClose={() => setSubscribing(null)}
          title={`认购 ${subscribing.n}`}
        >
          {/* 原型 `<div class="sub2">招股价 ${i.p} · 每手 ${i.lot} 股 · 入场费 ${i.fee}</div>` */}
          <Text style={[st.sheetSub, { color: colors.t3, fontSize: 13 * fontScale }]}>
            招股价 {subscribing.p} · 每手 {subscribing.lot} 股 · 入场费 {subscribing.fee}
          </Text>

          {/* `.fq > span` —— 13px / #677085 / display block / margin-bottom 8px */}
          <Text style={[st.fqLabel, { color: '#677085', fontSize: 13 * fontScale }]}>认购手数</Text>
          <View style={st.opts}>
            {LOTS_OPTIONS.map((l) => (
              <Chip key={l} label={l} active={lots === l} onPress={() => setLots(l)} />
            ))}
          </View>

          {/**
           * ⚠️ 用户需求 6：**新股只能现金申购，融资认购按钮删除**
           * —— 原型这里是一个 `.opts` 分段（现金认购 / 融资认购(10倍)），
           *    现改为**只读的说明文字**，不再提供切换入口（也没有可点的胶囊）。
           */}
          <Text style={[st.fqLabel, { color: '#677085', fontSize: 13 * fontScale }]}>认购方式</Text>
          <Text style={[st.wayText, { color: colors.t1, fontSize: 14 * fontScale }]}>{WAY}</Text>

          {/**
           * 原型 `<button class="pbtn" style="margin:20px 0 0;width:100%">确认认购</button>`
           *
           * ⚠️ 用户需求 18：之前这里用的是 `HeroGradient`（`--hero` 渐变），
           *    而 **纯白主题的 `--hero` 是纯白**（`linear-gradient(160deg,#FFFFFF,#F6F7F9 60%,#EDF0F4)`）
           *    → 白底 + 白字，按钮完全看不见（浅灰主题则是深灰渐变，与原型不一致）。
           *
           *    原型 `.pbtn{ background:var(--acg) }` = **强调色水平渐变**
           *    （`--acg: linear-gradient(90deg,var(--ac),var(--ac2))`），
           *    纯白主题 `--ac:#1F2633 / --ac2:#7D8799` → 深色渐变 + 白字，清晰可见。
           */}
          <ShiftPressable
            onPress={() => {
              /**
               * ⚠️ **后端接入** —— 新股认购（`POST /ipo/subscribe`）。
               *
               * 后端返回成功 ⇒ 写入本地记录并跳到「我的」模式；
               * 失败 ⇒ 提示后端错误文案（不写本地记录）。
               *
               * ⚠️ 审计模式跳过远端，直接走本地逻辑。
               */
              const doSubscribe = async () => {
                if (subscribing) {
                  if (!isAuditMode()) {
                    try {
                      await api.content.subscribeIpo(
                        subscribing.c,
                        Number(lots) || 1,
                      );
                    } catch (e) {
                      const msg =
                        e instanceof api.ApiError ? e.message : '认购失败，请稍后重试';
                      showToast(msg);
                      return;
                    }
                  }
                  /** 原型 `ipoDo(c)`：写入认购记录 → 跳到「我的」模式 */
                  setLocalMy((prev) => [
                    ...prev,
                    {
                      c: subscribing.c,
                      lots: Number(lots) || 1,
                      way,
                    },
                  ]);
                }
                setMyTick((n) => n + 1);
                setSubscribing(null);
                setMode('我的');
                setMineTab('全部');
              };
              void doSubscribe();
            }}
            style={st.confirmWrap}
          >
            {/**
             * ⚠️【需求 18】认购按钮配色 —— 必须**固定橙色渐变**，不能用 `colors.ac`。
             *
             * 原型 `20261102.html` L316：
             * ```css
             * .pbtn{display:block;margin:24px 16px;height:48px;width:calc(100% - 32px);
             *   border-radius:24px;background:linear-gradient(90deg,#FF8A2A,#FF6400);
             *   color:#fff;font-size:17px}
             * ```
             * ⇒ 原型用的是**固定橙**（`#FF8A2A → #FF6400`），**不随主题变化**。
             *
             * ❌ 旧实现用 `AccentGradient`（= `colors.ac → colors.ac2`），
             *    而 RN 主题 token 里：
             *      white    ac=#1F2633（近黑） ac2=#7D8799（浅灰）
             *      gray     ac=#3E4757        ac2=#8E99AB
             *      platinum ac=#9C7F4E        ac2=#D8C292
             *    ⇒ 渐变变成「深灰→浅灰」+ 白字，在 white / gray / platinum 的白色卡片上
             *      **几乎不可见**（这正是用户反馈的问题）。
             *
             * ✅ 现在改为与原型一致的固定橙渐变，并加 glow 阴影
             *    （原型 `.fbtn` L671：`box-shadow:0 6px 14px var(--glow)`），
             *    保证三个浅色主题下都有足够对比度。
             */}
            <LinearGradient
              colors={['#FF8A2A', '#FF6400']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={[
                st.confirmBtn,
                /**
                 * ⚠️ RNW 的 `boxShadow` 接受**字符串**（`shadowCss()` 的输出），
                 *    必须放在样式**对象**里（不能作为数组独立项）。
                 *    原型 `.fbtn` L671：`box-shadow:0 6px 14px var(--glow)`。
                 */
                { boxShadow: glowShadowCss(colors.glow, 6, 14) },
              ]}
            >
              <Text style={[st.confirmText, { fontSize: 15.5 * fontScale }]}>确认认购</Text>
            </LinearGradient>
          </ShiftPressable>
        </Sheet>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },

  /* ---------------- `.fhero` ---------------- */
  hero: {
    marginHorizontal: 12,
    marginTop: 12,
    borderRadius: 16,
    padding: 16,
    overflow: 'hidden',
    /**
     * ⚠️ **不要**用 legacy `shadow*` / `elevation` ——
     *    Android 上 `elevation` 会渲染成系统黑色阴影（用户实测反馈）。
     *    阴影由调用方注入 `boxShadow`。
     */
  },
  /** `.fhero>small{opacity:.75;font-size:12px}` */
  heroSmall: { fontWeight: '400' },
  /** `.ipo-ht{display:flex;justify-content:space-between;align-items:center}` */
  ipoHt: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  /**
   * `.ipo-sw{display:flex;padding:3px;border-radius:12px;background:rgba(0,0,0,.18);
   *         box-shadow:inset 0 1px 3px rgba(0,0,0,.25),inset 0 -1px 0 rgba(255,255,255,.12)}`
   */
  ipoSw: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 12,
    overflow: 'hidden',
  },
  /** `.ipo-sw span{min-width:72px;text-align:center;padding:6px 0;border-radius:9px;font-size:12.5px;font-weight:600;opacity:.85}` */
  ipoSwItem: {
    minWidth: 72,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    borderRadius: 9,
    opacity: 0.85,
  },
  ipoSwText: { fontWeight: '600', textAlign: 'center' },
  /** `.fhero>b{display:block;font-size:26px;margin:4px 0 12px;font-weight:700}` */
  heroTitle: { marginTop: 4, marginBottom: 12, fontWeight: '700' },
  /** `.frow3{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;font-size:13.5px;font-weight:600}` */
  frow3: { flexDirection: 'row', gap: 8 },
  frow3Item: { flex: 1 },
  /**
   * `.frow3 small{display:block;opacity:.7;font-size:11px;font-weight:400;margin-bottom:2px}`
   *
   * ⚠️ `letter-spacing: .2px` 来自 `.frow3`（`样式/components.css` L630），
   *    CSS 中会被 `small` 继承；RN 不继承 → 必须显式写上。
   */
  frow3Label: { marginBottom: 2, fontWeight: '400', letterSpacing: 0.2 },
  frow3Value: {},

  /* ---------------- `.ih` ---------------- */
  /** `.ih{display:flex;align-items:center;gap:6px}` */
  ih: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  /** `.ih b{font-size:15px}` */
  ihName: { fontWeight: '700' },
  /** `.mk{font-size:10px;line-height:14px;padding:0 3px;border-radius:2px;color:#fff;font-weight:600}` */
  mk: {
    color: '#FFFFFF',
    fontWeight: '600',
    lineHeight: 14,
    paddingHorizontal: 3,
    borderRadius: 2,
    overflow: 'hidden',
  },
  /** `.ih small{color:#98A1B2;font-size:11px}` */
  ihCode: {},
  /** `.ih em{margin-left:auto;font-style:normal;font-size:11px;color:var(--ac);background:var(--tint);padding:2px 8px;border-radius:10px;white-space:nowrap}` */
  ihStatus: {
    marginLeft: 'auto',
    paddingVertical: 2,
    paddingHorizontal: 8,
    borderRadius: 10,
    overflow: 'hidden',
  },

  /* ---------------- `.kv4` ---------------- */
  /** `.kv4{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;font-size:13px;font-weight:600;margin:10px 0 4px}` */
  /**
   * `.kv4{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;font-size:13px;font-weight:600;margin:10px 0 4px}`
   *
   * ⚠️ **外边距合并**（原型 `margin:10px 0 4px`）：
   *   - 上：与前一个兄弟 `.ih`（margin-bottom 0）合并 → 实际 10px（`marginTop:10` 保留）
   *   - 下：与后一个兄弟 `.fbtn`（margin-top 12）合并 → 实际 **12px**
   *     → CSS 是 `max(4, 12) = 12`，RN 若相加会得到 16px（每卡多 4px）。
   *   故这里把 `marginBottom` 归 0，把合并结果 12 交给 `.fbtn` 的 `marginTop`。
   */
  kv4: { flexDirection: 'row', gap: 6, marginTop: 10, marginBottom: 0 },
  kv4Item: { flex: 1 },
  /** `.kv4 small{display:block;font-size:10.5px;color:#98A1B2;font-weight:400;margin-bottom:2px}` */
  kv4Label: { marginBottom: 2, fontWeight: '400', letterSpacing: 0.2 },
  kv4Value: {},

  /* ---------------- `.kvr` ---------------- */
  /** `.kvr{display:flex;justify-content:space-between;gap:12px;padding:7px 0;font-size:12.5px}` */
  kvr: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 7 },
  /** `.kvr>b{font-weight:400;color:#98A1B2;flex:none}` */
  kvrLabel: { fontWeight: '400' },
  /** `.kvr>span{text-align:right}` */
  kvrValue: { textAlign: 'right' },

  /** `.fbtn{margin-top:12px}` */
  cardBtn: { marginTop: 12 },

  /* ---------------- `.empty` ---------------- */
  /** `.empty{text-align:center;padding:44px 0 60px;color:#999;font-size:13.5px}` */
  empty: { alignItems: 'center', paddingTop: 44, paddingBottom: 60 },

  /* ---------------- 申购弹层 ---------------- */
  /** `.sheet .sub2{font-size:13px;color:#999;text-align:center;margin:0 0 18px}` */
  sheetSub: { textAlign: 'center', marginBottom: 18 },
  /** `.fq>span{font-size:13px;color:#677085;display:block;margin-bottom:8px}` */
  fqLabel: { marginBottom: 8 },
  /** ⚠️ 用户需求 6：认购方式改为只读文本（现金认购），不再是可点胶囊 */
  wayText: { marginBottom: 16 },
  /** `.opts{display:flex;flex-wrap:wrap;gap:8px}` */
  opts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  /** `<button class="pbtn" style="margin:20px 0 0;width:100%">` */
  confirmWrap: { marginTop: 20 },
  confirmBtn: { height: 44, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  /** `.pbtn{font-size:15.5px;color:#fff}` —— 文字必须居中 */
  confirmText: { color: '#FFFFFF', fontSize: 15.5, textAlign: 'center' },
});
