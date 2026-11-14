/**
 * 通用 UI 组件层 —— 对应原型 `样式/components.css`
 *
 * 包含：
 *   Block        `.blk`    卡片区块（HUD 角标 + 立体阴影）
 *   SectionHeader `.sec-h`  区块标题（渐变竖条 + 闪烁圆点）
 *   Header       `.hd`     一级页头部（网格纹理 + 扫描光带 + 光晕）
 *   NavBar       `.nav`    二级页返回栏
 *   Segmented    `.flt`    筛选标签
 *   TabBar       `.tabs`   顶部 Tab（选中下划线）
 *   Button       `.btn-o`  按钮
 *   ListRow      `.srow`   列表行
 *   EmptyState   `.empty`  空状态
 */
import React, { useMemo } from 'react';
import { View, Text, StyleSheet, ViewStyle, TextStyle, StyleProp, ScrollView, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, RadialGradient as SvgRadialGradient, Stop, Circle } from 'react-native-svg';
import { useTheme, useLightHeader } from '../theme/ThemeContext';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsSubScreen } from '../theme/SubScreenContext';
import { FONT_SIZE } from '../theme/tokens';
import { Back, Mail, More } from '../icons/generated';
import { GridTexture } from './hero';
import { ScalePressable } from './press';
import { useAppStore } from '../store/useAppStore';
import { cardShadowCss, glowShadowCss } from '../theme/shadows';
import { useScanLight } from '../hooks/useAnimations';
/* ------------------------------------------------------------------ *
 * 卡片区块 —— 对应原型 `.blk`
 * ------------------------------------------------------------------ */

export function Block({
  children,
  style,
  title,
  extra,
  onPress,
  /**
   * 是否显示 HUD 四角刻线（原型 `.blk:after`）。
   *
   * 原型 `样式/components.css` L473：`.sub .blk:after{display:none}` —— 二级页容器 `.sub`
   * 内的 `.blk` **不显示**角标；一级页则显示（L536 `opacity:.35` / L518 暗夜 `.9`）。
   *
   * 默认值由 `useIsSubScreen()` 自动判定（二级页为 `false`），
   * 显式传参可覆盖。
   */
  hud,
}: {
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  title?: string;
  extra?: React.ReactNode;
  onPress?: () => void;
  hud?: boolean;
}) {
  const { colors } = useTheme();
  const isSub = useIsSubScreen();
  /** 最终是否绘制 HUD 角标 */
  const showHud = hud ?? !isSub;
  const body = (
    <>
      {(title || extra) && (
        <View style={s.secH}>
          {title ? <Text style={[s.secTitle, { color: colors.t1 }]}>{title}</Text> : <View />}
          {extra}
        </View>
      )}
      {children}
    </>
  );

  /**
   * 原型 `components.css` L521-523 / L546-547：
   *   `--sh1: 0 1px 2px rgba(16,32,72,.06), 0 4px 12px rgba(16,32,72,.06)`
   *   `--hl:  inset 0 1px 0 rgba(255,255,255,.9)`
   *   `.blk { box-shadow: var(--sh1), var(--hl); border: 1px solid rgba(255,255,255,.6) }`
   *
   * RN 只能表达单层外投影 + 边框：
   * - 描边宽度用 `1`（`1` 在 3x 屏上会被渲染成 1.5px，与原型 1px 不符）。
   * - `--hl` 顶部内高光用一层 1px 高的绝对定位 View 等价实现（见 `s.blockHighlight`）。
   * - `--sh1` 第一段 `0 1px 2px` 与第二段 `0 4px 12px` 差距极小，RN 取第二段。
   */
  /**
   * 原型 `20261102.html` L40735：
   *   `.blk,.loginbar,.lbar,.mgrid,.menu,.theme-card{margin:12px 12px 0;border-radius:16px}`
   * 但 L87505 的 `@media (max-width:480px)` **覆盖**为：
   *   `.blk,.loginbar,.lbar,.mgrid,.menu,.theme-card{ margin-left:8px; margin-right:8px }`
   *
   * ⚠️ RN 端永远是手机宽度（≤480px），故必须用 **8px**（不是 12px）。
   *    实测金标：`.blk` x=8 / 宽 374（390 - 8×2）。
   *
   * ⚠️ 该规则只作用于 `.blk` / `.loginbar` / `.lbar` / `.mgrid` / `.menu` / `.theme-card`，
   *    **不含** `.fcard` / `.fact` / `.fnote` 等 —— 它们在原型里恒为 12px，
   *    所以本组件之外的那些样式**不要**跟着改。
   *
   * ⚠️⚠️ **阴影必须用 `boxShadow`，不能用 legacy `shadow*` + `elevation`**
   *    （用户反馈：安卓 APP 上卡片背景出现**黑色阴影**）：
   *    Android 的 `elevation` 会渲染成**系统黑色阴影**，
   *    且 `shadowColor` / `shadowOpacity` 在 Android 上**不生效** ⇒ 无法调淡。
   *    RN 0.76+ 的 `boxShadow` 在 Android 上原生支持，可精确复刻
   *    原型的 `--sh1 + --hl`（含 inset 高光）。
   *    详见 `theme/shadows.ts` 的说明。
   */
  const container: ViewStyle = {
    backgroundColor: colors.card,
    marginTop: 12,
    marginHorizontal: 8,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.isDark ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.6)',
    boxShadow: cardShadowCss(colors.isDark),
    overflow: 'hidden',
  };

  if (onPress) {
    return (
      <ScalePressable
        onPress={onPress}
        scale={0.98}
        translateY={1}
        duration={120}
        style={[container, style]}
      >
        {showHud ? hudCorners(colors.ac, colors.ac2, colors.isDark ? 0.9 : 0.35) : null}
        {showHud ? <BlockHighlight isDark={colors.isDark} /> : null}
        {body}
      </ScalePressable>
    );
  }
  return (
    <View style={[container, style]}>
      {showHud ? hudCorners(colors.ac, colors.ac2, colors.isDark ? 0.9 : 0.35) : null}
      {showHud ? <BlockHighlight isDark={colors.isDark} /> : null}
      {body}
    </View>
  );
}

/**
 * 卡片顶部内高光 —— 原型 `--hl: inset 0 1px 0 rgba(255,255,255,.9)`
 * （暗夜主题 `inset 0 1px 0 rgba(255,255,255,.06)`）。
 *
 * RN 无法表达 inset 阴影，用一层 1px 高的绝对定位 View 等价实现。
 */
function BlockHighlight({ isDark }: { isDark: boolean }) {
  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        { top: 0, bottom: undefined, height: 1, backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.9)' },
      ]}
    />
  );
}

/* ------------------------------------------------------------------ *
 * 卡片 HUD 四角角标 —— 对应原型
 *   `.blk:after` 四角 L 形发光刻线（左上用 --ac，右下用 --ac2）
 *   透明度：浅色主题 .35（components.css:536），暗夜主题 .9（components.css:518）
 * ------------------------------------------------------------------ */
function hudCorners(ac: string, ac2: string, opacity: number) {
  const bar = { position: 'absolute' as const, opacity };
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {/* 左上：横 10×2 + 竖 2×10 */}
      <View style={[bar, { left: 0, top: 0, width: 10, height: 2, backgroundColor: ac }]} />
      <View style={[bar, { left: 0, top: 0, width: 2, height: 10, backgroundColor: ac }]} />
      {/* 右下：横 10×2 + 竖 2×10 */}
      <View style={[bar, { right: 0, bottom: 0, width: 10, height: 2, backgroundColor: ac2 }]} />
      <View style={[bar, { right: 0, bottom: 0, width: 2, height: 10, backgroundColor: ac2 }]} />
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 一级页头部背景 —— 对应原型 `.hd` / `.me-hd` 的背景层
 *
 * 原型 `components.css`：
 *   L538：`.hd,.me-hd,.statusbar{ background:var(--grid),var(--hd-bg) }`
 *   L353：`.hd:before,.me-hd:before{ right:-60px; top:-90px; width:220px; height:220px;
 *         border-radius:50%; background:radial-gradient(circle,var(--ac2),transparent 65%);
 *         opacity:.35 }`
 *   L604：`#app[data-theme=white] .hd:before,#app[data-theme=white] .me-hd:before{display:none}`
 *
 * —— 即：网格纹理（`--grid`）+ 主题头部渐变（`--hd-bg`）+ 右上角径向光球。
 * ------------------------------------------------------------------ */
/**
 * 右上角径向光球 —— 对应原型
 *   `.hd:before,.me-hd:before{ right:-60px; top:-90px; width:220px; height:220px;
 *     border-radius:50%; background:radial-gradient(circle,var(--ac2),transparent 65%);
 *     opacity:.35 }`
 *
 * ⚠️ 原型是**径向渐变**（中心 `--ac2` → 65% 处全透明），
 *    不是实色圆 + opacity —— 写成实色圆会得到一个边缘生硬的色块。
 */
function GlowOrb({ color }: { color: string }) {
  return (
    <View pointerEvents="none" style={s.glowOrb}>
      <Svg width={220} height={220} viewBox="0 0 220 220">
        <Defs>
          <SvgRadialGradient id="hdrGlow" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={color} stopOpacity={1} />
            <Stop offset="0.65" stopColor={color} stopOpacity={0} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </SvgRadialGradient>
        </Defs>
        <Circle cx={110} cy={110} r={110} fill="url(#hdrGlow)" />
      </Svg>
    </View>
  );
}

/**
 * 头部扫描光带 —— 对应原型 `.hd:after`（`样式/components.css` L354-355）
 * ```
 * .hd:after{ content:""; position:absolute; left:-40%; top:0; bottom:0; width:40%;
 *            background:linear-gradient(90deg,transparent,rgba(255,255,255,.12),transparent);
 *            animation:scan 6s linear infinite; pointer-events:none }
 * @keyframes scan{ to{ left:120% } }
 * ```
 *
 * —— 这条**横向渐变扫光**就是用户反馈的「资讯页要闻下方有渐变动效」。
 *
 * ⚠️ 原型最终态曾被 `.hd:after{display:none}` 覆盖（components.css:537），
 *    但用户明确要求保留该渐变动效，故此处按 L354 的原始定义还原。
 *
 * 实现：RN 无 `left` 动画 → 用 `translateX` 从 `-40%` 扫到 `120%`；
 * 渐变条用 `expo-linear-gradient` 表达
 * `transparent → rgba(255,255,255,.12) → transparent`。
 */
function ScanLight() {
  const { width } = useWindowDimensions();
  const translate = useScanLight(width);
  return (
    <View pointerEvents="none" style={s.scanBand}>
      <LinearGradient
        colors={['transparent', 'rgba(255,255,255,0.12)', 'transparent']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={[s.scanBeam, translate]}
      />
    </View>
  );
}

export function HeaderBackground({
  children,
  style,
  /** 是否渲染右上角光球（白色主题原型为 `display:none`） */
  orb = true,
}: {
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  orb?: boolean;
}) {
  const { colors, name } = useTheme();
  const isLight = useLightHeader();

  /** 与 `Header` 相同的 `--hd-bg` 采样逻辑（非等距分段 → 等距色标逼近） */
  const gradColors = useMemo<[string, string, ...string[]]>(() => {
    if (colors.hdMid === null) return [colors.hdFrom, colors.hdTo];
    const s = colors.hdMidStop ?? 0.55;
    const midIdx = s < 0.5 ? 1 : 2;
    const out: string[] = [];
    for (let i = 0; i < 4; i += 1) {
      if (i === midIdx) out.push(colors.hdMid);
      else if (i === midIdx - 1) out.push(colors.hdFrom);
      else if (i === midIdx + 1) out.push(colors.hdTo);
      else out.push(i < midIdx ? colors.hdFrom : colors.hdTo);
    }
    return out as [string, string, ...string[]];
  }, [colors.hdFrom, colors.hdMid, colors.hdTo, colors.hdMidStop]);

  /** 浅色头部主题（纯白）原型为纵向渐变，其余主题为横向 */
  const gradHorizontal = name !== 'white';

  return (
    <LinearGradient
      colors={gradColors}
      start={{ x: 0, y: 0 }}
      end={gradHorizontal ? { x: 1, y: 0 } : { x: 0, y: 1 }}
      style={style as StyleProp<ViewStyle>}
    >
      <GridTexture color={isLight ? '#000000' : '#FFFFFF'} opacity={isLight ? 0.03 : 0.07} />
      {orb && name !== 'white' ? <GlowOrb color={colors.ac2} /> : null}
      {children}
    </LinearGradient>
  );
}

/* ------------------------------------------------------------------ *
 * ⚠️ 原型 `.dots`（分页指示点）组件**已删除**。
 *
 * 依据：用户需求 2 —— 「市场页 8 个小卡片下方有个切换的小点，没有任何效果，
 * 要删除」。核查原型 `20261102.html`：
 *   · `renderMarket()` 三个 tab 分支**均不渲染** `.dots`；
 *   · `.dots` 仅存在于自选页 `renderWatch()`（L1260 / L1459）。
 * RN 侧自选页同样**不渲染**该指示点（用户明确要求删除所有无作用的切换点），
 * 故本组件已无任何引用，随之删除（含 `s.dots` / `s.dot` 样式）。
 * ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ *
 * 区块标题内联件 —— 对应原型 `.sec-h b` + `.sec-h b:before`
 *   `.sec-h b { font-size:14px; font-weight:600; padding-left:12px; position:relative }`
 *   `.sec-h b:before { content:""; position:absolute; left:0; top:3px; bottom:3px;
 *                      width:3px; border-radius:2px; background:var(--acg) }`
 *   `--acg: linear-gradient(90deg,var(--ac),var(--ac2))` → 横向渐变
 * ------------------------------------------------------------------ */

export function SecTitle({
  title,
  style,
  fontScale = 1,
}: {
  title: string;
  style?: StyleProp<TextStyle>;
  fontScale?: number;
}) {
  const { colors } = useTheme();
  return (
    <View style={s.secTitleWrap}>
      <LinearGradient
        colors={[colors.ac, colors.ac2]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={s.secBar}
      />
      <Text style={[s.secTitle, { color: colors.t1, fontSize: 14 * fontScale }, style]}>
        {title}
      </Text>
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 区块标题 —— 对应原型 `.sec-h`
 * ------------------------------------------------------------------ */

export function SectionHeader({
  title,
  extra,
  sub,
  onPressExtra,
}: {
  title: string;
  extra?: string;
  /** 右侧小字说明（如「交易中 10-29 09:45:55」） */
  sub?: string;
  onPressExtra?: () => void;
}) {
  const { colors } = useTheme();
  /**
   * 原型最终态 `.sec-h b:after { display:none }`（components.css:529）——
   * 早期版本的闪烁圆点已在「精简 + 立体」阶段被移除，故此处不再渲染。
   */
  return (
    <View style={s.secH}>
      <View style={s.secTitleWrap}>
        {/*
         * 原型 `.sec-h b:before { background:var(--acg) }`
         * 而 `--acg: linear-gradient(90deg,var(--ac),var(--ac2))`（design-tokens.css:9）
         * → **横向**渐变（左→右）。
         * ⚠️ 早期实现误用了纵向渐变（start y:0 → y:1），此处已修正。
         */}
        <LinearGradient
          colors={[colors.ac, colors.ac2]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={s.secBar}
        />
        <Text style={[s.secTitle, { color: colors.t1 }]}>{title}</Text>
      </View>
      {sub !== undefined ? (
        <Text style={[s.secExtra, { color: colors.t3 }]}>{sub}</Text>
      ) : extra !== undefined ? (
        <ScalePressable onPress={onPressExtra} scale={0.94} duration={120} hitSlop={8}>
          <Text style={[s.secExtra, { color: colors.t3 }]}>{extra}</Text>
        </ScalePressable>
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 一级页头部 —— 对应原型 `.hd`
 *   .hd        { background: 点阵 + var(--grid) + var(--hd-bg); padding:6px 16px 0 }
 *   .hd-top    { display:flex; align-items:center; justify-content:space-between; height:40px }
 *   .hd-title  { font-size:18px; font-weight:600; letter-spacing:.5px; display:flex; align-items:baseline; gap:8px }
 *   .hd-title[data-en]:after { 英文副标 9px letter-spacing 2px color:var(--ac2) }
 *   .hd-icons  { display:flex; gap:16px }  svg 22×22
 *   .hd:after  { 扫描光带 scan 6s linear infinite }
 *   .hd:before { 右上角径向光晕 }
 * ------------------------------------------------------------------ */

export function Header({
  title,
  subtitle,
  right,
  left,
  /** 头部底部内容（原型 `.hd` 内的 `.tabs` / `.ticker`，同样位于渐变头部内） */
  bottom,
}: {
  title: string;
  /** 英文副标（原型 `.hd-title[data-en]`） */
  subtitle?: string;
  right?: React.ReactNode;
  left?: React.ReactNode;
  bottom?: React.ReactNode;
}) {
  const { colors, fontScale, name } = useTheme();
  /** 浅色头部主题（纯白 / 浅灰 / 白金）文字转深色 */
  const isLight = useLightHeader();
  const fg = colors.headerInk;
  /**
   * ⚠️ 安卓 edge-to-edge（targetSdk 36 / Android 16 强制）下，
   *    状态栏区域在**渐变头部内部**（RN 根视图铺满整屏）。
   *
   *    原型 `20261102.html` L45 / L459 / L545：
   *      `.statusbar{ background:var(--grid),var(--hd-bg) }`
   *      `.hd,.me-hd,.statusbar{ background:... }`
   *    —— 状态栏与头部**共用同一套渐变 + 网格纹理**，
   *    所以留白必须**加在渐变容器内部**（`paddingTop`），
   *    渐变才能一路铺到屏幕顶边。
   *
   *    ⚠️ 若把留白加在**渐变容器外面**（如 `<View style={{paddingTop:insets.top}}>`），
   *    状态栏那一条会露出页面底色 `colors.bg`，
   *    在渐变头部上方形成一条**灰色断层**（与搜索框那条同类问题）。
   */
  const insets = useSafeAreaInsets();

  /**
   * 原型 `--hd-bg`（index.html:340-352, 582-591）：
   *   white    linear-gradient(180deg,#FFFFFF,#FFFFFF)  ← 纵向两段纯白
   *   gray     linear-gradient(90deg,#F1F3F6,#DDE2E9)  ← 横向两段
   *   gold     linear-gradient(90deg,#17110A 0%,#4E3613 55%,#A87A2A 100%)
   *   dark     linear-gradient(90deg,#050A16 0%,#0B1A3A 60%,#10306A 100%)
   *   platinum linear-gradient(90deg,#FBFAF7 0%,#ECE8DF 55%,#D9D1C0 100%)
   *
   * RN 的 expo-linear-gradient 只支持等距色标，
   * 故对三段渐变按 0 / midStop / 1 采样成 4 个等距色标，
   * 以逼近原型的非等距分段（55% / 60% 处的位置偏差 < 1.5%）。
   */
  const gradColors = useMemo<[string, string, ...string[]]>(() => {
    if (colors.hdMid === null) return [colors.hdFrom, colors.hdTo];
    const s = colors.hdMidStop ?? 0.55;
    // 在 [0,1] 上取 4 个等距采样点，并把中点色插到最近的采样位置
    const midIdx = s < 0.5 ? 1 : 2;
    const out: string[] = [];
    for (let i = 0; i < 4; i += 1) {
      if (i === midIdx) out.push(colors.hdMid);
      else if (i === midIdx - 1) out.push(colors.hdFrom);
      else if (i === midIdx + 1) out.push(colors.hdTo);
      else out.push(i < midIdx ? colors.hdFrom : colors.hdTo);
    }
    return out as [string, string, ...string[]];
  }, [colors.hdFrom, colors.hdMid, colors.hdTo, colors.hdMidStop]);

  /**
   * 浅色头部主题下原型是 `linear-gradient(180deg,#FFFFFF,#FFFFFF)`（纵向），
   * 其余主题是 `linear-gradient(90deg,...)`（横向）。
   */
  const gradHorizontal = name !== 'white';

  /**
   * 原型 `.hd` 阴影 —— **必须用 `boxShadow`**（RN legacy shadow 无法表达负 spread）。
   *
   * 原型 `样式/components.css`：
   * ```
   * L566  .hd{ ... box-shadow:0 8px 20px -6px var(--glow); z-index:2 }   ← 深色
   * L603  #app:is([data-theme=white],[data-theme=gray],[data-theme=platinum])
   *         .hd{ box-shadow:0 6px 18px -8px rgba(20,28,45,.18) }            ← 浅色
   * ```
   *
   * ⚠️ 关键：深色主题的光晕色是 **`var(--glow)`**（暗夜 = `rgba(59,232,255,.45)`，
   *    即青色渐变带），**不是** `--ac`（暗夜 `--ac` = `#D4AF5F` 金色）。
   *    之前 RN 侧误用 `colors.ac` 且 spread 缺 `-6px`，
   *    导致头部下沿没有原型那条青色/主题色**渐变光晕带**（用户反馈的
   *    「要闻下方没有渐变动效」）。
   *
   * `-6px` / `-8px` 为负 spread（阴影收缩），RN legacy shadow 不支持 → 必须走 `boxShadow`。
   */
  const headerShadow = isLight
    ? glowShadowCss('rgba(20,28,45,0.18)', 6, 18, -8)
    : glowShadowCss(colors.glow, 8, 20, -6);

  return (
    <View style={[s.headerOuter, { boxShadow: headerShadow }]}>
    <LinearGradient
      colors={gradColors}
      start={{ x: 0, y: 0 }}
      end={gradHorizontal ? { x: 1, y: 0 } : { x: 0, y: 1 }}
      style={[
        s.header,
        s.gHeader,
        bottom ? s.headerWithBottom : null,
        /**
         * ⚠️ 安全区留白**加在渐变容器内部** ——
         *    让 `--hd-bg` 渐变一路铺到屏幕顶边（状态栏区域），
         *    避免露出页面底色 `colors.bg` 形成灰色断层。
         *    `insets.top` = 状态栏 / 刘海高度；`+6` = 原型 `.hd{ padding:6px 16px 0 }`。
         */
        { paddingTop: insets.top + 6 },
      ]}
    >
      {/*
       * 原型最终态（components.css:538）：
       *   `.hd,.me-hd,.statusbar { background: var(--grid), var(--hd-bg) }`
       * —— 该规则覆盖了 L452 的 `radial-gradient(...)` 点阵层，
       *    所以头部 **不再有圆点阵**，只有 22px 网格线（--grid）。
       *    此处不渲染 DotPattern，仅渲染 GridTexture。
       */}
      <GridTexture color={isLight ? '#000000' : '#FFFFFF'} opacity={isLight ? 0.03 : 0.07} />
      {/* 原型 `.hd:before` 右上角径向光晕
          （components.css:353，opacity .35；
            `#app[data-theme=white] .hd:before { display:none }` components.css:604） */}
      {name !== 'white' ? <GlowOrb color={colors.ac2} /> : null}
      {/* 原型 `.hd:after` 扫描光带（components.css:354）
          `.hd:after{ left:-40%; top:0; bottom:0; width:40%;
             background:linear-gradient(90deg,transparent,rgba(255,255,255,.12),transparent);
             animation:scan 6s linear infinite }`
          —— 这就是头部（含资讯页「要闻」Tab 所在区域）那条**渐变扫光动效**，
             用 `useScanLight()` 1:1 还原。 */}
      <ScanLight />

      <View style={s.headerTop}>
        {left ? <View style={s.headerSide}>{left}</View> : null}
        <View style={s.headerTitleWrap}>
          <Text style={[s.headerTitle, { color: fg, fontSize: 18 * fontScale }]}>{title}</Text>
          {subtitle ? (
            <Text style={[s.headerSub, { color: isLight ? colors.ac : colors.ac2, fontSize: 9 * fontScale }]}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        <View style={[s.headerIcons, s.headerRight]}>{right}</View>
      </View>

      {/* 原型 `.hd` 内还包含 `.tabs` 与 `.ticker`（index.html:1008） */}
      {bottom}
    </LinearGradient>
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 头部图标按钮 —— 对应原型 `.hd-icons svg`（22×22）
 * 带 .88 缩放按压反馈
 * ------------------------------------------------------------------ */

export function HeaderIcon({
  children,
  onPress,
  accessibilityLabel,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  return (
    <ScalePressable
      onPress={onPress}
      scale={0.88}
      duration={150}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
    >
      {children}
    </ScalePressable>
  );
}

/* ------------------------------------------------------------------ *
 * 「更多」按钮 —— 对应原型 `.tabs .more`
 *   .more { flex:none; width:28px; display:flex; justify-content:flex-end }
 * 点击进入「频道管理」
 * ------------------------------------------------------------------ */

export function MoreButton({
  onPress,
  color,
}: {
  onPress?: () => void;
  color?: string;
}) {
  const { colors } = useTheme();
  const fg = color ?? colors.t3;
  return (
    <ScalePressable
      onPress={onPress}
      scale={0.88}
      duration={150}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel="频道管理"
    >
      {/* 原型 `.tabs .more svg { width:22px }`（components.css:458）
          —— 高度保持 SVG 自身的 24px（HTML 内联 width=28 height=24，宽度被 CSS 覆盖为 22px）。 */}
      <More width={22} height={24} color={fg} />
    </ScalePressable>
  );
}

/* ------------------------------------------------------------------ *
 * 消息角标 —— 对应原型
 *   [data-mail][data-n]:not([data-n=""]):after
 *   { position:absolute; top:-3px; right:-5px; min-width:15px; height:15px;
 *     padding:0 4px; border-radius:8px; background:var(--up); color:#fff;
 *     font-size:9px; line-height:15px; text-align:center; font-weight:600 }
 * ------------------------------------------------------------------ */

export function MailBadge({ count }: { count: number }) {
  const { up } = useTheme();
  if (count <= 0) return null;
  const text = count > 9 ? '9+' : String(count);
  return (
    <View style={[s.badge, { backgroundColor: up }]}>
      <Text style={s.badgeText}>{text}</Text>
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 消息图标按钮（含未读角标）—— 对应原型 `[data-mail][data-n]`
 * ------------------------------------------------------------------ */

export function MailButton({
  color,
  size = 22,
  onPress,
}: {
  color: string;
  size?: number;
  onPress?: () => void;
}) {
  /**
   * ⚠️ **2026-11-14 内测反馈 #1** —— 角标用**后端权威未读数**。
   *
   * 之前的问题：
   * - 只数本地 `readMsgs`，**忽略**后端每条消息的 `read` 字段
   *   ⇒ 「数字与消息内容对不上」；
   * - `readMsgs` 与 `messages` 都被持久化 ⇒ 退出登录后仍显示旧角标
   *   ⇒ 「没有信息却显示数字」。
   *
   * ⇒ 现在直接用 `GET /user/messages` 响应里的 `unreadCount`
   *   （文档 6.9 明确提供该字段）⇒ 后端说了算。
   *
   * ⚠️ `unreadCount === null` 表示**还没拉过** ⇒ 不显示角标（诚实空状态）。
   */
  const unreadCount = useAppStore((s) => s.unreadCount);
  const unread = typeof unreadCount === 'number' && unreadCount > 0 ? unreadCount : 0;

  return (
    <HeaderIcon onPress={onPress} accessibilityLabel="消息">
      <View>
        <Mail size={size} color={color} />
        <MailBadge count={unread} />
      </View>
    </HeaderIcon>
  );
}

/* ------------------------------------------------------------------ *
 * 二级页返回栏 —— 对应原型 `.nav`
 * ------------------------------------------------------------------ */

export function NavBar({
  title,
  subtitle,
  onBack,
  right,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  right?: React.ReactNode;
}) {
  const { colors, fontScale } = useTheme();
  /**
   * 原型 `样式/components.css` L255-259：
   *   `.nav{height:48px;flex:none;display:flex;align-items:center;justify-content:center;
   *         position:relative;background:#fff;font-size:18px;font-weight:500;
   *         border-bottom:1px solid var(--line)}`
   *   `.nav .bk{position:absolute;left:8px;top:0;height:48px;width:44px;display:flex;
   *             align-items:center;justify-content:center}`
   *   `.nav .rt{position:absolute;right:14px;font-size:14px;color:#666;font-weight:400;cursor:pointer}`
   *   `.nav .ttl{text-align:center;line-height:1.15}`
   *   `.nav .ttl small{display:block;font-size:11px;color:#999;font-weight:400}`
   *   L506（最终态）：`.nav{font-size:16px;height:44px}`
   *
   * ⚠️ 原型的返回键 `.bk` 与右侧动作 `.rt` 都是**绝对定位**，
   *    标题 `.ttl` 是唯一的流内子元素 → 标题永远处于整条栏的正中，
   *    且右侧文字（`全部已读` / `分享`）**宽度不受限、不会竖排**。
   *    RN 若用 `flex` 三段布局，右侧容器宽度固定 44px 会把 4 个汉字压成竖排，
   *    且标题中心会随左右宽度不等而偏移 —— 故此处完全按原型改为绝对定位。
   */
  return (
    <View style={[s.navBar, { backgroundColor: colors.card, borderBottomColor: colors.line }]}>
      {onBack ? (
        <ScalePressable
          onPress={onBack}
          scale={0.88}
          duration={150}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="返回"
          style={s.navBack}
        >
          <Back size={24} color={colors.t1} />
        </ScalePressable>
      ) : null}
      <View style={s.navTitleWrap} pointerEvents="none">
        <Text style={[s.navTitle, { color: colors.t1, fontSize: 16 * fontScale }]}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[s.navSub, { color: colors.t3, fontSize: 11 * fontScale }]}>{subtitle}</Text>
        ) : null}
      </View>
      {right ? <View style={s.navRight}>{right}</View> : null}
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 分段选择器 —— 对应原型 `.flt`
 * ------------------------------------------------------------------ */

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { label: string; value: T }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const { colors, fontScale } = useTheme();
  return (
    <View style={s.segRow}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <ScalePressable
            key={o.value}
            onPress={() => onChange(o.value)}
            scale={0.96}
            duration={100}
            style={[
              s.segItem,
              {
                backgroundColor: active ? colors.tint : 'transparent',
                borderColor: active ? colors.ac : 'transparent',
              },
            ]}
          >
            <Text
              style={[
                s.segText,
                {
                  color: active ? colors.ac : colors.t3,
                  fontSize: 13 * fontScale,
                  fontWeight: active ? '600' : '400',
                },
              ]}
            >
              {o.label}
            </Text>
          </ScalePressable>
        );
      })}
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 顶部 Tab 条 —— 对应原型 `.tabs`
 *   .tabs          { display:flex; align-items:center; height:38px }
 *   .tabs .hs      { display:flex; gap:22px; overflow-x:auto; flex:1 }
 *   .tab           { flex:none; font-size:14px; color:#999; height:38px; line-height:34px }
 *   .tab.on        { color:var(--t1); font-weight:600 }
 *   .tab.on:after  { 底部 18×3 圆角发光条, background:var(--ac2) }
 *   .tabs .more    { flex:none; width:28px; 右侧「更多」按钮 }
 * ------------------------------------------------------------------ */

export function TabBar({
  tabs,
  value,
  onChange,
  right,
  /** 右侧「更多」按钮（原型 `.tabs .more`） */
  more,
  /** 背景色（原型 `.tabs` 本身无背景，透出所在容器底色；默认透明） */
  background,
}: {
  tabs: string[];
  value: string;
  onChange: (t: string) => void;
  right?: React.ReactNode;
  more?: React.ReactNode;
  background?: string;
}) {
  const { colors, fontScale, name } = useTheme();
  /**
   * Tab 样式 —— 严格对齐原型 `样式/components.css` 的层叠结果：
   *
   * 基础（L56-61）：
   *   `.tabs { display:flex; align-items:center; position:relative; height:38px }`  ← L457 收敛
   *   `.tabs .hs { display:flex; gap:22px; overflow-x:auto; flex:1; padding-right:20px }`
   *   `.tab { flex:none; font-size:14px; height:38px; line-height:34px; color:#999; white-space:nowrap }`
   *   `.tab.on { color:var(--t1); font-weight:600 }`
   *   `.tab.on:after { bottom:3px; height:3px; border-radius:2px; background:var(--orange) }`
   *   `.tabs .more { flex:none; width:28px; display:flex; justify-content:flex-end }`
   *
   * 全局覆盖（L360-362，未限定主题）：
   *   `.tab { color:rgba(255,255,255,.6) }`  `.tab.on { color:#fff }`
   *   `.tab.on:after { background:var(--ac2); width:18px; box-shadow:0 0 10px var(--ac2) }`
   *   —— 注意 `width:18px` 覆盖了基础态的 24px，所有主题最终下划线均为 18px。
   *
   * 浅色头部主题覆盖（L595-597）：
   *   `.tab { color:#8A93A3 }`  `.tab.on { color:#1B1F2A }`
   *   `.tab.on:after { background:var(--ac); box-shadow:none }`
   *
   * 鎏金主题（L615）：
   *   `.tab.on:after { background:linear-gradient(90deg,#C08A2A,#F1D184); box-shadow:0 0 8px rgba(241,209,132,.7) }`
   */
  const isLightHeader = name === 'white' || name === 'gray' || name === 'platinum';

  /** 文字色（按主题，非按位置） */
  const inactiveColor = isLightHeader ? '#8A93A3' : 'rgba(255,255,255,0.6)';
  const activeColor = isLightHeader ? '#1B1F2A' : '#FFFFFF';

  /**
   * 原型 `.hs` 的右侧 15% 渐隐遮罩由 `mask-image` 实现，
   * Web 端直接用 CSS `mask-image` 1:1 还原（见 `tabsHs` 样式）。
   */

  return (
    // 原型 `.tabs` 无背景色，透出所在容器底色
    <View style={[s.tabsRow, background ? { backgroundColor: background } : null]}>
      {/**
       * 原型 `.tabs .hs { mask-image: linear-gradient(90deg,#000 85%,transparent) }`
       * —— 右侧 15% 渐隐，提示 Tab 列表可横向滚动。
       *
       * 遮罩必须精确落在 `.hs`（可横向滚动区）的右端：
       *   `.tabs` 宽 358（.hd padding 0 16px）→ `.more` 28 → `.hs` 宽 330
       *   遮罩区间 = [330 × 85%, 330] = [280.5, 330]，即 `.hs` 自身的右 15%。
       * RN 无 mask-image，用同色渐变层模拟；底色须与 `.hs` 透出的底色一致。
       */}
      <View style={s.tabsHs}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.tabsScroll}
        >
        {tabs.map((t) => {
          const active = t === value;
          return (
            <ScalePressable
              key={t}
              onPress={() => onChange(t)}
              scale={0.94}
              duration={120}
              style={s.tabItem}
              accessibilityRole="tab"
              accessibilityLabel={t}
            >
              <Text
                style={[
                  s.tabText,
                  {
                    color: active ? activeColor : inactiveColor,
                    fontWeight: active ? '600' : '400',
                    fontSize: 14 * fontScale,
                  },
                ]}
              >
                {t}
              </Text>
              {active ? (
                name === 'gold' ? (
                  // 原型 `.tab.on:after` 鎏金渐变（L615）
                  <LinearGradient
                    colors={['#C08A2A', '#F1D184']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={[s.tabIndicator, { width: 18 }]}
                  />
                ) : (
                  <View
                    style={[
                      s.tabIndicator,
                      {
                        width: 18,
                        backgroundColor: isLightHeader ? colors.ac : colors.ac2,
                        /**
                         * ⚠️ **必须用 `boxShadow`** —— legacy `shadow*` 在 Android 上不生效
                         *    （`shadowColor` 被忽略），会渲染成**黑色**阴影。
                         */
                        boxShadow: isLightHeader
                          ? 'none'
                          : glowShadowCss(colors.ac2, 0, 6),
                      },
                    ]}
                  />
                )
              ) : null}
            </ScalePressable>
          );
        })}
        </ScrollView>
      </View>
      {more ? <View style={s.tabsMore}>{more}</View> : null}
      {right}
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 按钮 —— 对应原型 `.btn-o`
 * ------------------------------------------------------------------ */

export function Button({
  label,
  onPress,
  variant = 'solid',
  disabled,
  style,
}: {
  label: string;
  onPress?: () => void;
  variant?: 'solid' | 'outline' | 'ghost';
  disabled?: boolean;
  style?: ViewStyle;
}) {
  const { colors, fontScale } = useTheme();
  const solidBg = disabled ? colors.line : colors.ac;
  const solidFg = disabled ? colors.t3 : colors.card;

  return (
    <ScalePressable
      onPress={disabled ? undefined : onPress}
      scale={0.97}
      duration={100}
      disabled={disabled}
      style={[
        s.btn,
        variant === 'solid' && { backgroundColor: solidBg },
        variant === 'outline' && { borderWidth: 1, borderColor: colors.ac },
        variant === 'ghost' && {},
        style,
      ]}
    >
      <Text
        style={[
          s.btnText,
          {
            color: variant === 'solid' ? solidFg : colors.ac,
            fontSize: FONT_SIZE.bodyLg * fontScale,
          },
        ]}
      >
        {label}
      </Text>
    </ScalePressable>
  );
}

/* ------------------------------------------------------------------ *
 * 列表行 —— 对应原型 `.srow`
 * ------------------------------------------------------------------ */

export function ListRow({
  children,
  onPress,
  style,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  style?: ViewStyle;
}) {
  const { colors } = useTheme();
  const base: ViewStyle = {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  };

  if (onPress) {
    return (
      <ScalePressable
        onPress={onPress}
        scale={0.98}
        translateY={1}
        duration={120}
        style={[base, style]}
      >
        {children}
      </ScalePressable>
    );
  }
  return <View style={[base, style]}>{children}</View>;
}

/* ------------------------------------------------------------------ *
 * 空状态 —— 对应原型 `.empty`
 *   .empty       { text-align:center; padding:44px 0 60px; color:#999; font-size:13.5px }
 *   .empty .ill  { width:130px; margin:0 auto 18px }
 *   .btn-line    { 描边按钮，圆形加号图标 }
 * ------------------------------------------------------------------ */

export function EmptyState({
  text,
  action,
  onAction,
  /** 顶部插画（对应原型 `.empty .ill`） */
  illustration,
}: {
  text: string;
  action?: string;
  onAction?: () => void;
  illustration?: React.ReactNode;
}) {
  const { colors, fontScale } = useTheme();
  return (
    <View style={s.empty}>
      {illustration ? <View style={s.emptyIll}>{illustration}</View> : null}
      <Text style={[s.emptyText, { color: colors.t3, fontSize: 13.5 * fontScale }]}>
        {text}
      </Text>
      {action ? (
        <ScalePressable
          onPress={onAction}
          scale={0.96}
          duration={120}
          style={[s.btnLine, { borderColor: colors.ac }]}
        >
          <View style={[s.btnLineIcon, { backgroundColor: colors.ac }]}>
            <Text style={s.btnLineIconText}>+</Text>
          </View>
          <Text style={[s.btnLineText, { color: colors.ac, fontSize: 16 * fontScale }]}>{action}</Text>
        </ScalePressable>
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 样式
 * ------------------------------------------------------------------ */

const s = StyleSheet.create({
  /**
   * ⚠️ 原型 `.dots` / `.dot` 样式条目已随 `Dots` 组件一并删除
   *    （用户需求 2：市场页那个无作用的小圆点要删除；自选页同样不渲染）。
   */
  secH: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 8,
  },
  secTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  /**
   * 原型 `components.css` L528（最终态）：`.sec-h b{ font-size:14px; font-weight:600; font-style:normal }`
   * L65：`.sec-h b{ padding-left:12px; position:relative }`
   * L66：`.sec-h b:before{ left:0; top:3px; bottom:3px; width:3px; border-radius:2px }`
   *
   * 原型实测（CDP 量测 `index.html`）：
   *   `.sec-h` padding `12px 14px 8px`、`b` 字号 14px / 600、`padding-left:12px`、
   *   `::before` 宽 3px / 高 13.77px（top 3 + bottom 3 相对 17px 行高）、radius 2px。
   */
  secBar: {
    width: 3,
    borderRadius: 2,
    /** 竖条高 = 行高 17 - top 3 - bottom 3 ≈ 14px */
    height: 14,
    /** 竖条与标题文字的间距 = 原型 `b` 的 `padding-left:12px` */
    marginRight: 12,
  },
  secTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  secExtra: {
    fontSize: 11,
  },

  header: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 6,
    overflow: 'hidden',
  },
  /** 原型 `.hd { padding:6px 16px 0 }` —— 含 `.tabs`/`.ticker` 时底部不额外留白 */
  headerWithBottom: {
    paddingBottom: 0,
  },
  /**
   * 头部外层 —— **只用于承载 `boxShadow`**。
   *
   * ⚠️ 为什么要单独一层：原型 `.hd{ box-shadow:0 8px 20px -6px var(--glow) }`
   *    的阴影是画在头部**下方**（outside）的投影；但 RN 的
   *    `s.header` 带 `overflow:'hidden'`（为了裁掉 `.hd:before` 光球与
   *    `.hd:after` 扫描光带），会把这圈投影一起裁掉。
   *
   *    所以拆成两层：
   *      · 外层 `headerOuter` —— 承载 `boxShadow`（不裁剪）✔
   *      · 内层 `header`（LinearGradient）—— 保留 `overflow:hidden` 裁剪网格纹理/光球/光带
   *
   * 原型依据：`.hd{ ... z-index:2 }`（components.css:566）——
   *    头部需要高于正文，否则下沿光晕会被正文底色盖住。
   */
  headerOuter: {
    position: 'relative',
    zIndex: 2,
  },
  /**
   * 原型 `.hd:after` 扫描光带容器（components.css:354）
   * —— `position:absolute; left:-40%; top:0; bottom:0; width:40%`
   *
   * 这里只放**定位框**（铺满头部，自身透明），
   * 真正的渐变光条由内层 `scanBeam` 通过 `translateX` 横向扫过。
   */
  scanBand: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    overflow: 'hidden',
  },
  /**
   * 原型 `.hd:after` 的渐变光条本体
   * —— `width:40%`（= 头部宽的 40%），`linear-gradient(90deg,transparent,rgba(255,255,255,.12),transparent)`
   */
  scanBeam: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: '40%',
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 40,
  },
  headerTitleWrap: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    flexShrink: 1,
  },
  headerIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  headerSide: {
    minWidth: 40,
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerRight: {
    justifyContent: 'flex-end',
  },
  headerTitle: {
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  /**
   * 原型 `components.css` L529（最终态，覆盖 L458 的 10px/2.5px/.85）：
   *   `.hd-title[data-en]:after { font-size:9px; letter-spacing:2px; opacity:.6 }`
   */
  headerSub: {
    letterSpacing: 2,
    opacity: 0.6,
  },

  /* 渐变头部 */
  gHeader: {
    overflow: 'hidden',
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 18,
  },
  glowOrb: {
    position: 'absolute',
    right: -60,
    top: -90,
    width: 220,
    height: 220,
    borderRadius: 110,
    opacity: 0.35,
  },

  /**
   * 原型 `components.css` L255：`.nav{height:48px; ...; border-bottom:1px solid var(--line)}`
   * L506（最终态）：`.nav{font-size:16px; height:44px}`
   *
   * 描边宽度用 `1`（`1` 在 3x 屏上会被渲染成 1.5px，与原型 1px 不符）。
   */
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 44,
    borderBottomWidth: 1,
  },
  /**
   * 原型 `.nav .bk{position:absolute;left:8px;top:0;height:48px;width:44px;
   *             display:flex;align-items:center;justify-content:center}`
   * —— 返回键绝对定位于 `left:8`，宽 44（图标 24 居中 → 中心在 8+22=30px）。
   * 标题在流内居中，原型 `.nav` 无水平内边距。
   */
  navBack: {
    position: 'absolute',
    left: 8,
    top: 0,
    bottom: 0,
    width: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -3,
    right: -5,
    minWidth: 15,
    height: 15,
    paddingHorizontal: 4,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '600',
    lineHeight: 15,
  },
  /**
   * 原型 `.nav .rt{position:absolute;right:14px;font-size:14px;color:#666;
   *             font-weight:400;cursor:pointer}`
   * —— 右侧动作绝对定位在 `right:14`，字号 14、字重 400；
   *    宽度自适应（不再固定 44px），故「全部已读」不会竖排。
   */
  navRight: {
    position: 'absolute',
    right: 14,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navTitle: {
    textAlign: 'center',
    fontWeight: '500',
  },
  navTitleWrap: {
    flex: 1,
    alignItems: 'center',
  },
  navSub: {
    marginTop: 1,
  },

  segRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 4,
  },
  segItem: {
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: 3,
    borderWidth: 1,
    marginRight: 10,
  },
  segText: {
    fontSize: 13,
  },

  tabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 38,
  },
  /**
   * 原型 `.tabs .hs { display:flex; gap:22px; overflow-x:auto; flex:1; padding-right:20px;
   *                    mask-image:linear-gradient(90deg,#000 85%,transparent) }`
   * —— `.hs` 是可横向滚动的 Tab 容器，`flex:1` 占据 `.tabs` 除 `.more` 外的剩余宽度。
   */
  tabsHs: {
    flex: 1,
    flexDirection: 'row',
    overflow: 'hidden',
    // 原型 `.hs` 的右侧 15% 渐隐遮罩（`mask-image`）。
    // RN 核心样式不支持 `maskImage`，但 RNW 会把未知属性透传到 DOM，
    // 故此处用类型断言注入 —— Web 端 1:1 还原，Native 端静默忽略。
    ...({
      maskImage: 'linear-gradient(90deg,#000 85%,transparent)',
      WebkitMaskImage: 'linear-gradient(90deg,#000 85%,transparent)',
    } as object),
  },
  /**
   * 右侧 15% 渐隐遮罩（原生端兜底：与头部底色一致的渐变层）。
   * 仅在 Web 端 `maskImage` 生效时才需要，因此 Web 端不再渲染此层。
   */
  tabsFadeWrap: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: '15%',
    overflow: 'hidden',
    display: 'none',
  },
  tabsFade: {
    flex: 1,
  },
  /** 原型 `.tabs .hs { display:flex; gap:22px; overflow-x:auto; flex:1; scrollbar-width:none; padding-right:20px; mask-image:linear-gradient(90deg,#000 85%,transparent) }`
      注意：`.hs` 本身 **没有左内边距** —— 16px 来自外层 `.hd { padding:6px 16px 0 }`。
      RN 中 Header 已带 paddingHorizontal:16，故此处不可再加 paddingHorizontal，否则左侧会多出 16px。 */
  tabsScroll: {
    flexDirection: 'row',
    paddingRight: 20,
    gap: 22,
    alignItems: 'center',
  },
  tabsMore: {
    width: 28,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  tabItem: {
    height: 38,
    justifyContent: 'center',
  },
  tabText: {
    lineHeight: 34,
  },
  tabIndicator: {
    position: 'absolute',
    bottom: 3,
    alignSelf: 'center',
    height: 3,
    borderRadius: 2,
    shadowOpacity: 1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
  },
  btn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 18,
  },
  btnText: {
    fontWeight: '500',
  },

  empty: {
    alignItems: 'center',
    paddingVertical: 44,
    paddingBottom: 60,
  },
  emptyIll: {
    width: 130,
    marginBottom: 18,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 13.5,
  },
  btnLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 28,
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: 40,
    paddingVertical: 8,
  },
  btnLineIcon: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnLineIconText: { color: '#FFFFFF', fontSize: 15, lineHeight: 18, fontWeight: '700' },
  btnLineText: { fontWeight: '500' },
});
