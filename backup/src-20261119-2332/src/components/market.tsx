/**
 * 市场相关组件 —— 对应原型
 *   `组件/市场/05_A股·A股.html`          .icard / .grid / .gi / .srow / .dist
 *   `组件/市场/06_A股·市场涨跌分布.html`  .bars / .bar / .blabels / .ratio
 *   `组件/市场/07_A股·行业板块.html`      .ind
 *   `组件/市场/08_A股·热门A股.html`        .srow
 *   `组件/市场/09_港股·香港.html`          .ticker
 *
 * 动效：
 *   .icard:active   translateY(1px) scale(.98)   → usePressScale
 *   .srow:active    translateY(1px) scale(.98)   → usePressScale
 *   .gi:active      scale(.94)                  → usePressScale
 *   .tk-in          animation tk 36s linear infinite → useMarquee
 *   .bar i          transition height .6s cubic-bezier(.2,.8,.2,1) → useBarHeight
 *   .icard:before   顶部发光刻线
 */
import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, Animated } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Path } from 'react-native-svg';
import { useTheme } from '../theme/ThemeContext';
import { cardShadowCss, glowShadowCss } from '../theme/shadows';
import { QUOTES, findQuote } from '../data/quotes';
import { fx, fxOrDash, fmtPercent, direction, sign, calcChange } from '../utils/format';
import { useBarHeight, useMarquee, useFlash } from '../hooks/useAnimations';
import { ScalePressable } from './press';
import { useLiveQuote, useLivePriceMap, usePriceTick } from '../hooks/useLiveQuotes';
import { useTrendSeries } from '../hooks/useRemoteData';

/* ------------------------------------------------------------------ *
 * 指数卡 —— 对应原型 `.icard`
 * ------------------------------------------------------------------ */

export function IndexCard({
  code,
  onPress,
  width,
}: {
  code: string;
  onPress?: () => void;
  /**
   * 卡片宽度。
   * 原型 `.icard { width: calc((100% - 16px)/3) }` —— 3 等分减去 2 个 8px 间隙。
   * 传 `'31%'` 会导致卡片略窄于原型（因为父级已用 gap:8px 制造间隙）。
   */
  width?: number | string;
}) {
  const { colors, up, down, fontScale, name: themeName } = useTheme();
  /** 原型 `.icard:active / .srow:active { transform: translateY(1px) scale(.98) }` */
  const q = findQuote(code);
  const live = useLiveQuote(code);
  /** 原型 `.icard .p.flash` —— 价格刷新时闪一下 */
  const flash = useFlash(live.p);
  if (!q) return null;

  const pct = live.pct;
  const dir = live.dir;
  const c = dir === 'up' ? up : dir === 'down' ? down : colors.t3;

  /**
   * 原型 `.icard.up / .icard.down` 的渐变底 —— 分浅色 / 暗色两套：
   *   浅色（white / gray / gold / platinum）:
   *     .icard.up   { background:linear-gradient(180deg,#fff 0%,#FFF3F3 100%) }
   *     .icard.down { background:linear-gradient(180deg,#fff 0%,#EFFAF4 100%) }
   *   暗色（dark）:
   *     .icard.up   { background:linear-gradient(180deg,#1A2338,#2A1A22) }
   *     .icard.down { background:linear-gradient(180deg,#1A2338,#132A24) }
   */
  const bg: [string, string] = colors.isDark
    ? dir === 'up'
      ? ['#1A2338', '#2A1A22']
      : dir === 'down'
        ? ['#1A2338', '#132A24']
        : ['#1A2338', '#1A2338']
    : dir === 'up'
      ? ['#FFFFFF', '#FFF3F3']
      : dir === 'down'
        ? ['#FFFFFF', '#EFFAF4']
        : ['#FFFFFF', '#FAFBFC'];

  return (
    <ScalePressable
      onPress={onPress}
      scale={0.98}
      translateY={1}
      duration={200}
      style={[
        st.card,
        {
          width: width ?? '31%',
          /**
           * 原型 `.icard { box-shadow: var(--sh1), var(--hl) }`
           *
           * ⚠️⚠️ **必须用 `boxShadow`，不能用 legacy `shadow*` + `elevation`**
           *    （用户反馈：安卓 APP 上市场指数卡背景出现**黑色阴影**）：
           *    Android 的 `elevation` 渲染成**系统黑色阴影**，
           *    且 `shadowColor` / `shadowOpacity` 在 Android 上**不生效** ⇒ 无法调淡。
           *    RN 0.76+ 的 `boxShadow` 在 Android 上原生支持。
           *    详见 `theme/shadows.ts` 的说明。
           */
          boxShadow: cardShadowCss(colors.isDark),
        },
      ]}
    >
      {/* 原型 `.icard:before` 顶部发光刻线 */}
      <View
        style={[
          st.cardTick,
          {
            backgroundColor: c,
            boxShadow: glowShadowCss(c, 0, 8),
          },
        ]}
      />
      <LinearGradient colors={bg} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={st.cardBg}>
        <Text
          numberOfLines={1}
          style={[st.cardName, { color: colors.isDark ? '#C9D6EA' : '#7A8499', fontSize: 11.5 * fontScale }]}
        >
          {q.name}
        </Text>
        <Animated.Text
          style={[
            st.cardPrice,
            {
              color: c,
              fontSize: 18.5 * fontScale,
              fontVariant: ['tabular-nums'], letterSpacing: 0.2,
              opacity: flash,
              /**
               * 原型 `components.css` L478（最终态）：
               *   `.icard .p { font-size:18.5px; text-shadow:0 0 14px color-mix(in srgb, var(--c) 30%, transparent) }`
               * L613：`#app:is([data-theme=gold],[data-theme=platinum]) .icard .p { text-shadow:none }`
               *  —— 金色 / 白金主题取消发光。
               */
              textShadowColor:
                themeName === 'gold' || themeName === 'platinum'
                  ? 'transparent'
                  : `${c}4D`,
              textShadowRadius: 14,
              textShadowOffset: { width: 0, height: 0 },
            },
          ]}
        >
          {/**
           * ⚠️ **2026-11-14** —— 后端没给价时**诚实显示 `--`**。
           *
           * 实测：港股 4 个指数（`HSI` / `HSTECH` / `HSCEI` / `HSI2611`）
           * 与美股 `YM`（道指）的 `p` 都是 **0**（后端没取到行情）。
           * ⇒ 直接 `fx(0)` 会显示成 `0.00`，像是有真实报价但值为零 ⇒ 误导。
           * ⇒ 这里显示 `--`（与页面其它「后端未提供字段」的处理一致）。
           */}
          {live.p > 0 ? fx(live.p, q.d) : '--'}
        </Animated.Text>
        <Text
          style={[
            st.cardChange,
            { color: c, fontSize: 10.5 * fontScale, fontVariant: ['tabular-nums'], letterSpacing: 0.2 },
          ]}
        >
          {/* 原型 `.icard .c` 显示「涨跌额 + 涨跌幅」，如 `+46.59 +1.27%` */}
          {live.p > 0 ? (
            <>
              {sign(live.change)} {fx(live.change, q.d)} {fmtPercent(pct)}
            </>
          ) : (
            /** 后端没给价 ⇒ 涨跌幅也无从谈起 ⇒ 诚实显示 `--` */
            '--'
          )}
        </Text>
      </LinearGradient>
    </ScalePressable>
  );
}

/* ------------------------------------------------------------------ *
 * 行情行 —— 对应原型 `.srow`
 * ------------------------------------------------------------------ */

export function StockRow({
  code,
  onPress,
  onAddWatch,
  watched,
  showAdd,
  mode = 'watch',
  /** 是否为列表首项（首项不画分隔线，对应原型 `.srow+.srow:before`） */
  first = true,
  /** 是否在「名称」与「价格」之间显示迷你走势图（原型 `stockRow` 的 watch 模式） */
  showSpark = false,
  /**
   * ⭐ **是否显示涨跌幅色块**（2026-11-14 用户需求）。
   *
   * ## 背景
   *
   * 原实现里涨跌幅色块**只在 `mode === 'watch'` 渲染** ⇒
   * `mode="hot"`（热门A股 / 热门港股 / 热门美股）**三档市场全都没有涨跌幅**。
   *
   * ## 现在的规则
   *
   * ```
   * showPct === undefined  → 跟随 mode（watch 显示 / hot 不显示）
   * showPct === true      → 强制显示（热门列表用）
   * showPct === false     → 强制隐藏
   * ```
   *
   * ⚠️ **搜索结果行**（`SearchScreen`）保持**不显示** ——
   *    原型 `组件/功能页/78_搜索.html` 的结果行只有 `.p` + `.add`，没有 `.c` 色块。
   */
  showPct,
  /**
   * ⚠️ **后端接入** —— 远端行情覆盖。
   *
   * 用于搜索结果：后端返回的标的可能不在本地静态行情表里
   * （如美股 `gb_msft`），此时用后端的名称 / 价格 / 精度渲染。
   *
   * ⚠️ `change` = 后端**涨跌额**（`/market/quotes` 口径），
   *   用于反推涨跌幅（后端 `prev` 对 CN/HK 不可信）。
   */
  override,
}: {
  code: string;
  onPress?: () => void;
  onAddWatch?: () => void;
  watched?: boolean;
  showAdd?: boolean;
  /** watch：带涨跌幅色块；hot：带加自选按钮 */
  mode?: 'watch' | 'hot';
  first?: boolean;
  showSpark?: boolean;
  /** ⭐ 涨跌幅色块开关（undefined = 跟随 mode） */
  showPct?: boolean;
  /** 远端行情覆盖（名称 / 最新价 / 昨收 / 小数位 / 市场 / 涨跌额） */
  override?: {
    name: string;
    p: number;
    prev: number;
    d: number;
    mkt: string;
    /** 后端涨跌额（`/market/quotes` 口径） */
    change?: number;
    /**
     * ⚠️ **2026-11-19** —— **代码**（兜底用）。
     *
     * 场景：热门榜改走 `GET /market/rank`（不经过 `applyRemoteQuotes` 写表）
     * ⇒ `findQuote(code)` **查不到** ⇒ `q2.code` 为空 ⇒ 行里少显示代码。
     */
    code?: string;
    /**
     * ⚠️ **2026-11-19** —— **市场标签**（`.mk` 徽标）。
     *
     * ⚠️ 原型 `.mk.CN / .mk.HK / .mk.US`（`20261102.html` L117）
     *    用的是**市场**代码，不是交易所（`SH`/`SZ`）。
     * ⇒ `override` 场景传 `mkt`（`CN`/`HK`/`US`）⇒ 与原型一致。
     */
    exch?: string;
  };
}) {
  const { colors, up, down, fontScale } = useTheme();
  /** 原型 `.icard:active / .srow:active { transform: translateY(1px) scale(.98) }` */
  const q = findQuote(code);
  const live = useLiveQuote(code);
  /** 原型 `.srow .p.flash` —— 价格刷新闪烁 */
  const flash = useFlash(live.p);
  /** ⚠️ **后端接入** —— 远端覆盖优先 */
  const q2 = override
    ? ({
        ...(q ?? ({} as ReturnType<typeof findQuote>)),
        name: override.name,
        p: override.p,
        prev: override.prev,
        d: override.d,
        mkt: override.mkt,
        /**
         * ⚠️ **2026-11-19** —— 补齐 `code` / `exch`。
         *
         * 之前 `override` 分支**不覆盖**这两个字段 ⇒
         *  - `code`：静态表里没有该标的时 ⇒ 行里**少显示代码**；
         *  - `exch`：静态表里的旧值（可能是 `CNY` 这种脏值）会**被照搬显示**。
         */
        code: override.code ?? q?.code ?? code,
        exch: override.exch ?? q?.exch,
      } as NonNullable<ReturnType<typeof findQuote>>)
    : q;
  if (!q2) return null;

  /**
   * ⚠️ **2026-11-14 实测复核** —— 涨跌幅用 `calcChange()`
   *   （后端 `change` 在 CN/HK = %，US 不可用；口径由 `calcChange` 内部分流）。
   *
   * `override` 场景（搜索结果）里 `override.prev` 同样不可信，
   * ⇒ 优先用 `override.change`（若提供），否则退回静态表的 `q.change`
   * （后者同样来自后端 `/market/quotes` 覆盖）。
   */
  const overrideCalc = override
    ? calcChange(override.p, override.prev, override.change ?? q?.change)
    : null;
  const pct = overrideCalc ? overrideCalc.pct : live.pct;
  const dir = overrideCalc ? direction(overrideCalc.change) : live.dir;
  const c = dir === 'up' ? up : dir === 'down' ? down : colors.t3;
  /** ⚠️ **后端接入** —— 远端覆盖时用后端价格 */
  const price = override ? override.p : live.p;

  const mkBg = q2.mkt === 'CN' ? '#F0912C' : q2.mkt === 'HK' ? '#E5484D' : '#3E7BF2';
  const mkText = q2.exch ?? q2.mkt;

  return (
    <ScalePressable
      onPress={onPress}
      scale={0.98}
      translateY={1}
      duration={200}
      style={[st.row, { backgroundColor: colors.card }]}
      pressedBackground={colors.isDark ? '#16203A' : '#FAFAFA'}
    >
      {/* 原型 `.srow+.srow:before` —— 相邻行之间的内缩分隔线 */}
      {!first ? (
        <View style={[st.rowSep, { backgroundColor: 'rgba(120,135,165,0.12)' }]} />
      ) : null}
      <View style={st.rowName}>
        <Text style={[st.rowTitle, { color: colors.t1, fontSize: 14.5 * fontScale }]}>
          {q2.name}
        </Text>
        <View style={st.rowMeta}>
          <Text style={[st.mkTag, { backgroundColor: mkBg, fontSize: 10 * fontScale }]}>
            {mkText}
          </Text>
          <Text style={[st.rowCode, { color: colors.t3, fontSize: 11 * fontScale }]}>
            {q2.code}
          </Text>
        </View>
      </View>

      {/**
       * 原型 `stockRow(k,'watch')` 的右侧结构：
       *   `${S.spark ? spark(k) : ''}<div class="p num">…</div><div class="c num">…</div>`
       *
       * ⚠️ `spark` 在 **价格之前**，即走势图位于「名称 ↔ 价格」之间（行中间）。
       *    原 RN 侧把走势图放在整行**最右**（价格之后）→ 位置不符，已修正。
       *    `.spk{ width:56px; height:22px; margin-right:6px; flex:none }`
       */}
      {showSpark ? (
        <View style={st.sparkBox}>
          <Sparkline code={code} width={56} height={22} />
        </View>
      ) : null}

      <Animated.Text
        style={[
          st.rowPrice,
          { color: c, fontSize: 15 * fontScale, fontVariant: ['tabular-nums'], letterSpacing: 0.2, opacity: flash },
        ]}
      >
        {/**
         * ⚠️ **2026-11-14 全接口实测** —— 后端美股 12 只个股**全部**返回
         *   `p = 0`（`gb_aapl` / `gb_msft` / `gb_nvda` …），A 股 / 港股正常。
         * ⇒ `fx(0)` 会渲染成 `0.00`，看起来像「有报价但值为零」⇒ **误导**。
         * ⇒ 统一显示 `--`（诚实空状态）。
         */}
        {fxOrDash(price, q2.d)}
      </Animated.Text>

      {/**
       * ⭐ **涨跌幅色块**（2026-11-14 用户需求：「热门A股，港股，美股，都没有涨跌幅，需要加上」）。
       *
       * ## 原来的 bug
       *
       * 条件写死 `mode === 'watch'` ⇒ `mode="hot"`（热门A股 / 热门港股 / 热门美股）
       * **三档市场全部没有涨跌幅**。
       *
       * ## 现在的规则
       *
       * ```
       * showPct === undefined → 跟随 mode（watch 显示 / hot 不显示）
       * showPct === true     → 强制显示（热门列表传 true）
       * showPct === false    → 强制隐藏
       * ```
       *
       * ⚠️ **搜索结果行**保持不显示 —— 原型 `组件/功能页/78_搜索.html`
       *    的结果行只有 `.p` + `.add`，没有 `.c` 色块。
       */}
      {(showPct ?? mode === 'watch') ? (
        <Text
          style={[
            st.rowPct,
            {
              backgroundColor: c,
              color: '#FFFFFF',
              fontSize: 13 * fontScale,
              /**
               * ⚠️ **必须用 `boxShadow`** —— legacy `shadow*` 在 Android 上不生效
               *    （`shadowColor` 被忽略），会渲染成**黑色**阴影。
               */
              boxShadow: glowShadowCss(c, 2, 6),
            },
          ]}
        >
          {fmtPercent(pct)}
        </Text>
      ) : null}

      {showAdd ? (
        <ScalePressable
          onPress={onAddWatch}
          hitSlop={8}
          scale={0.88}
          style={[st.addBtn, { borderColor: watched ? '#DDDDDD' : colors.ac }]}
        >
          <Text
            style={[
              st.addBtnText,
              {
                color: watched ? colors.t3 : colors.ac,
                fontSize: (watched ? 14 : 17) * fontScale,
              },
            ]}
          >
            {watched ? '✓' : '+'}
          </Text>
        </ScalePressable>
      ) : null}
    </ScalePressable>
  );
}

/* ------------------------------------------------------------------ *
 * 行情跑马灯 —— 对应原型 `.ticker` / `.tk-in`
 * 动效：`animation: tk 36s linear infinite`（无缝横向滚动）
 * ------------------------------------------------------------------ */

/**
 * 跑马灯价格 —— 对应原型 `.tk em.num.flash`
 * 原型 `.flash { animation: fl .6s }` / `@keyframes fl { 0%{opacity:.35} 100%{opacity:1} }`
 * 价格变动时闪一下（0.35 → 1 透明度，600ms）。
 */
function TickerPrice({
  code,
  price,
  digits,
  color,
  fontScale,
}: {
  code: string;
  price: number;
  digits: number;
  color: string;
  fontScale: number;
}) {
  const tick = usePriceTick(code);
  const opacity = useFlash(tick);
  return (
    <Animated.Text
      style={[
        st.tkPrice,
        { color, fontSize: 11 * fontScale, fontVariant: ['tabular-nums'], letterSpacing: 0.2, opacity },
      ]}
    >
      {fx(price, digits)}
    </Animated.Text>
  );
}

export function Ticker({
  codes,
  onPressCode,
}: {
  codes: string[];
  onPressCode?: (code: string) => void;
}) {
  const { colors, up, down, fontScale, name } = useTheme();
  /** 实时价格映射（跑马灯随行情跳动） */
  const priceMap = useLivePriceMap(codes);

  /**
   * 单份内容宽度（= 跑马灯一次循环的位移量）。
   *
   * 原型 `.tk-in { width:max-content }` + `@keyframes tk { to { transform:translateX(-50%) } }`
   * 位移 -50% 恰好等于「单份内容宽度」，实现无缝循环。
   *
   * 位移量必须等于**可见内容中单份的真实宽度**。
   *
   * ⚠️ 早期实现用「离屏量测容器」测量，量到的是静态价格 + `0.00%` 的宽度，
   *    与可见行（实时价格 + `+0.87%`，且带 tabular-nums）不一致，
   *    导致位移量偏小 ~460px，跑马灯循环出现空白 / 跳变。
   *    现改为直接测量**可见的第一份副本**的宽度。
   */
  const [halfW, setHalfW] = useState(0);

  /**
   * 测量单份内容宽度（第一份副本的 onLayout）
   *
   * ⚠️ 用户反馈「banner 偶尔不走了」的根因之一：
   *   行情跳动会让价格文本宽度变化（`+0.87%` → `+12.36%`），
   *   若每次都更新 `halfW`，跑马灯的循环位移量会反复改变，
   *   动画被 stop + `setValue(0)` ⇒ **跳回起点 / 停摆**。
   * ⇒ 这里对宽度变化做**死区过滤**：变化 < 8px 一律忽略，
   *   只有真正变宽（如切换市场导致代码列表变化）才更新。
   */
  const measure = useCallback((w: number) => {
    if (w <= 0) return;
    setHalfW((prev) => (Math.abs(prev - w) < 8 ? prev : w));
  }, []);

  /**
   * 主题适配 —— 严格对齐原型：
   *   `.ticker { height:26px; background:rgba(0,0,0,.12) }`（深色底）
   *   `#app:is([data-theme=white],[data-theme=gray],[data-theme=platinum]) .ticker { background:rgba(0,0,0,.035); border-top-color:rgba(0,0,0,.05) }`
   *   `#app:is([data-theme=white],[data-theme=gray],[data-theme=platinum]) .tk { color:#6B7486; border-right-color:rgba(0,0,0,.06) }`
   *   `#app:is([data-theme=white],[data-theme=gray],[data-theme=platinum]) .tk em { color:#1B1F2A }`
   * 金色 / 暗夜主题沿用深色 ticker 底 + 白色文字。
   */
  const isLightTicker = name === 'white' || name === 'gray' || name === 'platinum';
  const tickerBg = isLightTicker ? 'rgba(0,0,0,0.035)' : 'rgba(0,0,0,0.12)';
  const tickerBorder = isLightTicker ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.1)';
  const tkNameColor = isLightTicker ? '#6B7486' : 'rgba(255,255,255,0.75)';
  const tkPriceColor = isLightTicker ? '#1B1F2A' : '#FFFFFF';
  const tkItemBorder = isLightTicker ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.1)';
  /** 跑马灯位于深色 header 内，渐隐遮罩需与 ticker 底色一致 */
  const fadeColor = isLightTicker ? 'rgba(0,0,0,0.035)' : 'rgba(0,0,0,0.12)';
  /**
   * 原型 `.ticker { mask-image: linear-gradient(90deg,transparent,#000 8%,#000 92%,transparent) }`
   * —— 左边缘 0~8% 由透明渐变为不透明，右边缘 92%~100% 反向。
   * 8% / 8% 的宽度按 390px 视口为 31.2px。
   */
  const fadeWidth = Math.round(390 * 0.08);

  const marquee = useMarquee(36000, halfW);

  return (
    <View style={[st.ticker, { backgroundColor: tickerBg, borderTopColor: tickerBorder }]}>
      <Animated.View style={[st.tickerInner, marquee]}>
        {/**
         * 原型 `.tk-in` 内是「同一份内容连续渲染两遍」，
         * `@keyframes tk { to { transform:translateX(-50%) } }` 位移 -50% 实现无缝循环。
         *
         * 这里拆成两个子容器（copy1 / copy2），
         * 这样可以单独用 copy1 的 onLayout 精确测出「单份宽度」，
         * 作为跑马灯的循环位移量 —— 必须与可见内容完全一致。
         */}
        <View style={st.tickerCopy} onLayout={(e) => measure(e.nativeEvent.layout.width)}>
          {codes.map((code) => {
            const q = QUOTES[code];
            if (!q) return null;
            const p = priceMap[code] ?? q.p;
            /**
             * ⚠️ **2026-11-13 / 2026-11-14** —— 涨跌幅用 `calcChange()`。
             *   （后端 `prev` 对 CN/HK 不可信，自算会恒为 0 ⇒ 跑马灯全灰）
             */
            const { change, pct } = calcChange(p, q.prev, q.change);
            const dir = direction(change);
            const c = dir === 'up' ? up : dir === 'down' ? down : colors.t3;
            /** ⚠️ 后端没给价（港股 4 指数 / 美股 YM 实测 `p = 0`）⇒ 诚实显示 `--` */
            const hasPrice = p > 0;
            return (
              <ScalePressable
                key={code}
                onPress={onPressCode ? () => onPressCode(code) : undefined}
                scale={0.96}
                duration={100}
                style={[st.tkItem, { borderRightColor: tkItemBorder }]}
              >
                <Text style={[st.tkName, { color: tkNameColor, fontSize: 11 * fontScale }]}>
                  {q.name}
                </Text>
                <TickerPrice
                  code={code}
                  price={hasPrice ? p : 0}
                  digits={q.d}
                  color={tkPriceColor}
                  fontScale={fontScale}
                />
                <Text
                  style={[
                    st.tkPct,
                    { color: c, fontSize: 11 * fontScale, fontVariant: ['tabular-nums'], letterSpacing: 0.2 },
                  ]}
                >
                  {hasPrice ? fmtPercent(pct) : '--'}
                </Text>
              </ScalePressable>
            );
          })}
        </View>
        <View style={st.tickerCopy}>
          {codes.map((code) => {
            const q = QUOTES[code];
            if (!q) return null;
            const p = priceMap[code] ?? q.p;
            /**
             * ⚠️ **2026-11-13 / 2026-11-14** —— 涨跌幅用 `calcChange()`。
             *   （后端 `prev` 对 CN/HK 不可信，自算会恒为 0 ⇒ 跑马灯全灰）
             */
            const { change, pct } = calcChange(p, q.prev, q.change);
            const dir = direction(change);
            const c = dir === 'up' ? up : dir === 'down' ? down : colors.t3;
            /** ⚠️ 后端没给价（港股 4 指数 / 美股 YM 实测 `p = 0`）⇒ 诚实显示 `--` */
            const hasPrice = p > 0;
            return (
              <ScalePressable
                key={code}
                onPress={onPressCode ? () => onPressCode(code) : undefined}
                scale={0.96}
                duration={100}
                style={[st.tkItem, { borderRightColor: tkItemBorder }]}
              >
                <Text style={[st.tkName, { color: tkNameColor, fontSize: 11 * fontScale }]}>
                  {q.name}
                </Text>
                <TickerPrice
                  code={code}
                  price={hasPrice ? p : 0}
                  digits={q.d}
                  color={tkPriceColor}
                  fontScale={fontScale}
                />
                <Text
                  style={[
                    st.tkPct,
                    { color: c, fontSize: 11 * fontScale, fontVariant: ['tabular-nums'], letterSpacing: 0.2 },
                  ]}
                >
                  {hasPrice ? fmtPercent(pct) : '--'}
                </Text>
              </ScalePressable>
            );
          })}
        </View>
      </Animated.View>
      {/**
       * 渐隐遮罩 —— RN 无 mask-image，用与 ticker 底色同色的渐变层模拟。
       * 方向必须与原型 mask 一致：
       *   左侧：transparent → 底色（内容从左边缘「淡入」）
       *   右侧：底色 → transparent
       */}
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(0,0,0,0)', fadeColor]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={[st.tickerFadeLeft, { width: fadeWidth }]}
      />
      <LinearGradient
        pointerEvents="none"
        colors={[fadeColor, 'rgba(0,0,0,0)']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={[st.tickerFadeRight, { width: fadeWidth }]}
      />
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 涨跌分布柱状图 —— 对应原型 `.bars` + `.blabels` + `.ratio`
 * 动效：`.bar i { transition: height .6s cubic-bezier(.2,.8,.2,1) }`
 * ------------------------------------------------------------------ */

export function DistributionChart({
  items,
}: {
  /**
   * ⚠️ **2026-11-16 后端结构变更** —— `items[]` 现在带 `key` / `min` / `max`。
   *
   * 实测：`{"key":"limit_up","label":"涨停","min":9.9,"max":null,"count":43}`
   *
   * ⇒ 用 `key`（稳定标识）作 React `key`，`label` 只作展示文案。
   */
  items: { key?: string; label: string; count: number }[];
}) {
  const { colors, up, down, fontScale } = useTheme();
  const max = Math.max(...items.map((i) => i.count), 1);
  const half = Math.floor(items.length / 2);

  /** 涨跌家数统计（原型 `.ratio.num`） */
  const upCount = items.slice(0, half).reduce((s, i) => s + i.count, 0);
  const flatCount = items[half]?.count ?? 0;
  const downCount = items.slice(half + 1).reduce((s, i) => s + i.count, 0);

  return (
    <View style={st.distWrap}>
      <View style={st.bars}>
        {items.map((item, i) => {
          const isUp = i < half;
          const isDown = i > half;
          const c = isUp ? up : isDown ? down : '#B8BEC9';
          const h = Math.max(6, (item.count / max) * 140);
          return (
            <BarColumn key={item.key ?? item.label} label={item.label} count={item.count} color={c} height={h} fontScale={fontScale} />
          );
        })}
      </View>
      <View style={[st.blabels, { borderTopColor: colors.line }]}>
        {items.map((item) => (
          <Text
            key={item.key ?? item.label}
            numberOfLines={1}
            style={[st.blabel, { color: colors.isDark ? '#6B7891' : '#A3ABBA', fontSize: 9.5 * fontScale }]}
          >
            {item.label}
          </Text>
        ))}
      </View>

      {/* 涨跌比条 */}
      <View style={st.ratio}>
        <Text style={[st.ratioNum, { color: up, fontSize: 11 * fontScale }]}>
          ⬆{upCount}
        </Text>
        <View style={st.ratioTrack}>
          <View style={{ flex: upCount, backgroundColor: up }} />
          <View style={{ flex: flatCount, backgroundColor: '#AAAAAA' }} />
          <View style={{ flex: downCount, backgroundColor: down }} />
        </View>
        <Text style={[st.ratioNum, { color: down, fontSize: 11 * fontScale }]}>
          {downCount}⬇
        </Text>
      </View>
    </View>
  );
}

/** 单根柱子（带高度动画 `transition: height .6s cubic-bezier(.2,.8,.2,1)`） */
function BarColumn({
  label,
  count,
  color,
  height,
  fontScale,
}: {
  label: string;
  count: number;
  color: string;
  height: number;
  fontScale: number;
}) {
  const animated = useBarHeight(height, 600);
  return (
    <View style={st.barCol}>
      <Text style={[st.barNum, { color, fontSize: 10.5 * fontScale }]}>{count}</Text>
      <Animated.View
        style={[
          st.barFill,
          {
            height: animated,
            /**
             * ⚠️ **必须用 `boxShadow`** —— legacy `shadow*` 在 Android 上不生效
             *    （`shadowColor` 被忽略），会渲染成**黑色**阴影。
             */
            boxShadow: glowShadowCss(color, 0, 6),
          },
        ]}
      >
        {/* 原型 `.bar i` 渐变填充 + 3D 描边 */}
        <LinearGradient
          colors={[color, `${color}66`]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 行业板块 —— 对应原型 `.ind`
 * ------------------------------------------------------------------ */

export function SectorRow({
  name,
  change,
  leader,
  leaderChange,
}: {
  name: string;
  change: number;
  leader: string;
  leaderChange: number;
}) {
  const { colors, up, down, fontScale } = useTheme();
  /**
   * ⚠️ **2026-11-14 全接口实测复核** —— 板块 `change` 就是**涨跌幅 %**。
   *
   * 取证（11 个板块逐一比对「板块 `change`」与「其成分股 `change` 的均值」）：
   * ```
   * 半导体  sector.change = 0.02   成分股均值 = 0.0233   ★一致
   * 医药    sector.change = -0.01  成分股均值 = -0.0133  ★一致
   * 零售    sector.change = -0.02  成分股均值 = -0.0200  ★一致
   * ```
   * ⇒ 后端板块 `change` **无需换算**，直接当百分比用。
   *
   * ⚠️ **旧实现（2026-11-13）把它当小数 ×100** ⇒ 半导体会显示成 `+2.00%`
   *   （真实 `+0.02%`）⇒ **放大 100 倍**，现已修正。
   */
  const sectorPct = change;
  const c = sectorPct >= 0 ? up : down;
  const lc = leaderChange >= 0 ? up : down;

  return (
    <View style={st.sectorItem}>
      <Text style={[st.sectorName, { color: colors.t1, fontSize: 14 * fontScale }]}>
        {name}
      </Text>
      <Text style={[st.sectorPct, { color: c, fontSize: 19 * fontScale }]}>
        {fmtPercent(sectorPct)}
      </Text>
      <Text style={[st.sectorLeader, { color: colors.t3, fontSize: 11.5 * fontScale }]}>
        {leader}
        <Text style={{ color: lc }}>{fmtPercent(leaderChange)}</Text>
      </Text>
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 功能宫格项 —— 对应原型 `.gi`
 * 动效：`.gi:active { transform: scale(.94) }`
 * ------------------------------------------------------------------ */

export function GridIcon({
  icon: Icon,
  label,
  onPress,
  color,
}: {
  icon: React.ComponentType<{ size?: number; color?: string }>;
  label: string;
  onPress: () => void;
  /** 文字与图标颜色（默认跟随主题） */
  color?: string;
}) {
  const { colors, fontScale } = useTheme();
  /**
   * 图标颜色 —— 对应原型 `.ic2` 的 `--icink`：
   *   `--icink:#14171F`（浅色）/ `#E8EDF5`（暗夜）（components.css:773-774）
   * ⚠️ **不是** `--ac` —— 鎏金主题 `--ac:#C08A2A`、暗夜 `--ac:#D4AF5F`，
   *    若用强调色会与原型明显不符。
   *
   * 文字颜色 —— 对应原型 `#app .gi { color:#2A2E37 }` / 暗夜 `#C9D6EA`
   *   （components.css:786-787）。
   *
   * 注：原型最终态 `.gi svg.ic2 { background:none!important; border:0!important; box-shadow:none!important }`
   *   （components.css:788）—— 宫格图标不带底色方块，故此处不绘制背景。
   */
  const iconColor = color ?? (colors.isDark ? '#E8EDF5' : '#14171F');
  const labelColor = colors.isDark ? '#C9D6EA' : '#2A2E37';

  return (
    <ScalePressable
      onPress={onPress}
      scale={0.94}
      duration={150}
      style={st.gridItem}
    >
      <Icon size={30} color={iconColor} />
      <Text style={[st.gridLabel, { color: labelColor, fontSize: 12.5 * fontScale }]}>{label}</Text>
    </ScalePressable>
  );
}

/* ------------------------------------------------------------------ *
 * 迷你走势线 —— 对应原型 `spark()`
 * ------------------------------------------------------------------ */

export function Sparkline({
  code,
  width = 60,
  height = 24,
}: {
  code: string;
  width?: number;
  height?: number;
}) {
  const { up, down } = useTheme();
  const q = findQuote(code);
  const live = useLiveQuote(code);
  /**
   * ⭐ **2026-11-15 用户需求** —— 「自选的走势线需要将拉取的数据改至 100 条」。
   *
   * 真实 1 分钟 K 线序列（100 根）⇒ 画出真实的分时走势。
   * 未拉到时降级为「昨收 → 现价」两点直线（保留旧行为，不空白）。
   */
  const trend = useTrendSeries(code);
  if (!q) return null;

  const change = live.change;
  const c = change >= 0 ? up : down;

  /**
   * ⚠️ **2026-11-12：不再用 `Math.sin()` 合成假走势**。
   *
   * 之前是「基于演示数据生成确定性走势」⇒ 迷你图展示的是**编造的波动**。
   *
   * ⇒ 有真实 K 线时画真实曲线；
   *   没有时只画**两个真实数据点**：
   *    左端 = 昨收基准线（`prev`），右端 = 当前价（`p`）。
   */
  const prev = q.prev || live.p;

  /* ---------- 有真实走势数据 ⇒ 画折线 ---------- */
  if (trend.length >= 2) {
    const mn = Math.min(...trend);
    const mx = Math.max(...trend);
    const amp2 = mx - mn || Math.max(Math.abs(mn) * 0.002, 0.0001);
    const stepX = width / (trend.length - 1);
    const y = (v: number) => {
      const ratio = (v - mn) / amp2;
      return height - 2 - ratio * (height - 4);
    };
    const d = trend
      .map((v, i) => `${i === 0 ? 'M' : 'L'}${(i * stepX).toFixed(1)} ${y(v).toFixed(1)}`)
      .join(' ');
    const lastY = y(trend[trend.length - 1]);
    return (
      <View style={{ width, height }}>
        <Svg width={width} height={height}>
          <Path d={d} stroke={c} strokeWidth={1.5} fill="none" strokeLinejoin="round" />
          <Circle cx={width} cy={lastY} r={1.8} fill={c} />
        </Svg>
      </View>
    );
  }

  /* ---------- 无数据 ⇒ 降级为两点直线 ---------- */
  const amp = Math.max(Math.abs(change), prev * 0.002);
  const dir = change >= 0 ? 1 : -1;
  /** 左端：昨收水平（中间线）；右端：当前价水平 */
  const yLeft = height / 2;
  const yRight = height / 2 - dir * (Math.abs(change) / amp) * (height / 2 - 2);
  const d = `M0 ${yLeft.toFixed(1)} L${width.toFixed(1)} ${yRight.toFixed(1)}`;
  /** 末端圆点 */
  const dotY = yRight;

  return (
    <View style={{ width, height }}>
      <Svg width={width} height={height}>
        <Path d={d} stroke={c} strokeWidth={1.5} fill="none" strokeLinejoin="round" />
        <Circle cx={width} cy={dotY} r={1.8} fill={c} />
      </Svg>
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 样式
 * ------------------------------------------------------------------ */

const st = StyleSheet.create({
  card: {
    borderRadius: 10,
    /**
     * ⚠️ 用户需求 5：「指数卡底部有一段留白」——
     *
     * 原因：原型 `.icard` 的**渐变背景是画在卡片本体上的**，
     * 所以 `padding` 区域**也被背景铺满**。
     *
     * RN 侧原本写成 `card(有 padding) > LinearGradient(有 padding)`，
     * 于是渐变只覆盖中间那块，**上下左右各留一圈**露出卡片自身
     * （`st.card` 没有 `backgroundColor` ⇒ 完全透明），
     * 透出页面底色 ⇒ 卡片底部出现一段空白。
     *
     * ⇒ 把 padding **全部移到渐变内部**（`cardBg`），
     *   渐变即铺满整张卡，底部不再留白。
     */
    alignItems: 'center',
    borderWidth: 0,
    overflow: 'hidden',
    /**
     * ⚠️ **不要**在这里写 legacy `shadow*` / `elevation` ——
     *    Android 上 `elevation` 会渲染成系统黑色阴影（用户实测反馈）。
     *    阴影统一由调用方用 `boxShadow: cardShadowCss(colors.isDark)` 注入。
     */
  },
  cardBg: {
    alignItems: 'center',
    /**
     * `alignSelf: 'stretch'` —— 让渐变**铺满整张卡**（横向拉伸到卡宽），
     * 配合 `card` 已无 padding ⇒ 卡片四角到底都是渐变色，无留白。
     */
    alignSelf: 'stretch',
    /** 原型 `.icard{ padding:10px 2px 8px }` */
    paddingTop: 10,
    paddingBottom: 8,
    paddingHorizontal: 2,
  },
  cardTick: {
    position: 'absolute',
    left: '50%',
    top: 0,
    width: 28,
    height: 2,
    borderRadius: 2,
    marginLeft: -14,
    /**
     * ⚠️ **必须用 `boxShadow`** —— legacy `shadow*` 在 Android 上不生效
     *    （`shadowColor` 被忽略），会渲染成**黑色**阴影。
     *    具体颜色（涨跌色）由调用方注入。
     */
  },
  cardName: {
    width: '100%',
    textAlign: 'center',
    letterSpacing: 0.5,
  },
  cardPrice: {
    fontWeight: '700',
    marginVertical: 2,
    letterSpacing: 0.3,
  },
  cardChange: {
    fontWeight: '400',
  },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 0,
    overflow: 'hidden',
  },
  /** 原型 `.srow+.srow:before` —— 相邻行之间的内缩分隔线 */
  rowSep: {
    position: 'absolute',
    left: 14,
    right: 14,
    top: 0,
    height: 1,
  },
  rowName: {
    flex: 1,
    minWidth: 0,
  },
  rowTitle: {
    fontWeight: '500',
  },
  rowMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
    gap: 4,
  },
  mkTag: {
    color: '#FFFFFF',
    fontWeight: '600',
    lineHeight: 14,
    paddingHorizontal: 3,
    borderRadius: 2,
    overflow: 'hidden',
  },
  rowCode: {
    fontVariant: ['tabular-nums'], letterSpacing: 0.2,
  },
  /** 原型 `.spk{ width:56px; height:22px; margin-right:6px; flex:none }` */
  sparkBox: { marginRight: 6, alignSelf: 'center' },
  rowPrice: {
    width: 84,
    textAlign: 'right',
    fontWeight: '600',
  },
  rowPct: {
    width: 74,
    marginLeft: 12,
    textAlign: 'center',
    borderRadius: 6,
    paddingVertical: 5,
    fontWeight: '600',
    overflow: 'hidden',
  },
  /**
   * 原型 `样式/components.css` L120：
   *   `.srow .add{width:30px;height:30px;border-radius:50%;border:1px solid var(--orange);
   *              color:var(--orange);font-size:20px;line-height:26px;text-align:center;
   *              margin-left:14px}`
   * L495（最终态）：`.srow .add{width:26px;height:26px;line-height:22px;font-size:17px}`
   * L400（主题化）：`.srow .add{border-color:var(--ac);color:var(--ac)}`
   * L121：`.srow .add.ok{border-color:#ddd;color:#bbb;font-size:14px}`
   */
  addBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 14,
  },
  /**
   * 原型用 `line-height:22px` + `text-align:center` 让 `+` 在 26px 圆内垂直居中。
   * RN 的 `Text` 默认按**基线**对齐，单个 `+` 会明显偏下 ——
   * 故必须显式给出绝对行高并去掉 Android 的 font padding 补偿，
   * 再用 `textAlignVertical:'center'` 让文字在容器内垂直居中。
   */
  addBtnText: {
    fontWeight: '600',
    lineHeight: 22,
    includeFontPadding: false,
    textAlignVertical: 'center',
    marginTop: -1,
  },

  ticker: {
    height: 26,
    borderTopWidth: 1,
    overflow: 'hidden',
    // 原型 `.ticker { margin:0 -16px }` —— 在 `.hd`（padding 0 16px）内左右出血
    marginHorizontal: -16,
  },
  tickerInner: {
    flexDirection: 'row',
    alignItems: 'center',
    // 原型 `.tk-in { height:100% }` —— 与 ticker 等高，文字垂直居中
    height: '100%',
  },
  /** 原型 `.tk-in` 内的「单份内容」容器 —— 两份并排构成可无缝循环的内容 */
  tickerCopy: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  /** 原型 `.ticker` 左右渐隐遮罩（底色由 JS 按主题注入） */
  tickerFadeLeft: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
  },
  tickerFadeRight: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
  },
  tkItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    borderRightWidth: 1,
  },
  /** 原型 `.tk b { font-weight:500 }` */
  tkName: { fontWeight: '500' },
  /** 原型 `.tk em { font-style:normal; color:#fff; font-weight:600 }` */
  tkPrice: {
    fontWeight: '600',
  },
  /** 原型 `.tk i { font-style:normal; color:var(--c); font-weight:600 }` */
  tkPct: {
    fontWeight: '600',
  },

  distWrap: {
    paddingHorizontal: 14,
    paddingTop: 14,
  },
  bars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    height: 150,
    gap: 0,
  },
  barCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    height: '100%',
  },
  barNum: {
    marginBottom: 5,
    fontWeight: '500',
    opacity: 0.9,
    letterSpacing: 0.2,
  },
  barFill: {
    width: 10,
    borderTopLeftRadius: 5,
    borderTopRightRadius: 5,
    borderBottomLeftRadius: 1,
    borderBottomRightRadius: 1,
  },
  blabels: {
    flexDirection: 'row',
    gap: 0,
    borderTopWidth: 1,
    paddingTop: 6,
    marginTop: 2,
  },
  blabel: {
    flex: 1,
    textAlign: 'center',
  },

  ratio: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 2,
  },
  ratioNum: {
    fontWeight: '600',
    fontVariant: ['tabular-nums'], letterSpacing: 0.2,
  },
  ratioTrack: {
    flex: 1,
    height: 3,
    borderRadius: 2,
    flexDirection: 'row',
    overflow: 'hidden',
  },

  sectorItem: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 4,
  },
  sectorName: {
    fontWeight: '500',
  },
  sectorPct: {
    fontWeight: '700',
  },
  sectorLeader: {
    fontWeight: '400',
  },

  gridItem: {
    width: '25%',
    alignItems: 'center',
    gap: 9,
  },
  gridLabel: {
    textAlign: 'center',
  },
});
