/**
 * 渐变主视觉组件 —— 对应原型 `样式/components.css` 中的：
 *   .fhero   渐变 + 网格纹理的大数字卡
 *   .fact    四宫格快捷按钮
 *   .fbtn    渐变主按钮
 *   .pbtn    渐变大按钮（提交类）
 *
 * 原型使用 `--grid`（22px 网格纹理）与 `--hero`（160deg 渐变）叠加，
 * 这里用 react-native-svg 的 Pattern 还原网格，用 expo-linear-gradient 还原渐变。
 */
import React from 'react';
import { View, Text, StyleSheet, ViewStyle, StyleProp } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, {
  Defs,
  Pattern,
  Path,
  Rect,
  Circle,
  LinearGradient as SvgLinearGradient,
  Stop,
  Mask,
  Text as SvgText,
} from 'react-native-svg';
import { useTheme } from '../theme/ThemeContext';
import { cardShadowCss, glowShadowCss, shadowCss } from '../theme/shadows';
import { NUM_TEXT_STYLE } from '../theme/tokens';
import { ShiftPressable } from './press';

/* ------------------------------------------------------------------ *
 * 圆点纹理叠加层
 *   原型 `.hd,.me-hd,.statusbar { background: radial-gradient(rgba(255,255,255,.16) 1px, transparent 1.2px) 0 0/14px 14px, var(--grid), var(--hd-bg) }`
 * ------------------------------------------------------------------ */

export function DotPattern({
  color = 'rgba(255,255,255,0.16)',
  size = 14,
  radius = 1,
  opacity = 1,
  style,
}: {
  /** 圆点颜色 */
  color?: string;
  /** 点阵间距（px） */
  size?: number;
  /** 圆点半径（px） */
  radius?: number;
  opacity?: number;
  style?: ViewStyle;
}) {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity }, style]}>
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern id="dotTex" patternUnits="userSpaceOnUse" width={size} height={size}>
            <Circle cx={radius} cy={radius} r={radius} fill={color} />
          </Pattern>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#dotTex)" />
      </Svg>
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 网格纹理叠加层
 * ------------------------------------------------------------------ */

export function GridTexture({
  color,
  size = 22,
  opacity = 0.07,
  style,
}: {
  /** 网格线颜色 */
  color?: string;
  /** 网格间距（px） */
  size?: number;
  opacity?: number;
  style?: ViewStyle;
}) {
  const { colors } = useTheme();
  const line = color ?? (colors.isDark ? '#FFFFFF' : '#000000');
  const path = `M ${size} 0 L 0 0 0 ${size}`;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, style]}>
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern
            id="gridTex"
            patternUnits="userSpaceOnUse"
            width={size}
            height={size}
          >
            <Path d={path} stroke={line} strokeWidth={1} fill="none" />
          </Pattern>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#gridTex)" opacity={opacity} />
      </Svg>
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 渐变背景（--hero）
 * ------------------------------------------------------------------ */

export function HeroGradient({
  colors: override,
  style,
  angle,
  children,
}: {
  colors?: [string, string, string];
  style?: StyleProp<ViewStyle>;
  /**
   * CSS 渐变角度（度）—— 原型的 `--hero: linear-gradient(160deg, ...)`。
   * RN 的 `LinearGradient` 只有 0~1 的相对起止点，需按盒子尺寸换算。
   */
  angle?: number;
  children?: React.ReactNode;
}) {
  const { colors } = useTheme();
  const c = override ?? ([colors.heroFrom, colors.heroMid, colors.heroTo] as [string, string, string]);
  const pt = angle != null ? cssGradientPoints(angle) : undefined;
  return (
    <LinearGradient
      colors={c}
      start={pt?.start ?? { x: 0, y: 0 }}
      end={pt?.end ?? { x: 1, y: 1 }}
      style={style as StyleProp<ViewStyle>}
    >
      {children}
    </LinearGradient>
  );
}

/* ------------------------------------------------------------------ *
 * CSS 渐变角度 → RN LinearGradient 起止点
 * ------------------------------------------------------------------ */

/**
 * CSS `linear-gradient(<angle>deg, ...)` 的角度换算。
 *
 * CSS 规范：`0deg` = 从下往上（to top），`90deg` = 从左往右（to right），
 * 角度按**顺时针**递增。
 *
 * RN 的 `start`/`end` 是相对于盒子的归一化坐标（0~1），
 * 直接用 `cos/sin` 会因盒子非正方形而失真 —— CSS 的 `to top/right` 语义
 * 实际上是「渐变线指向某个角的对角方向」，故这里按 CSS 的
 * "magic corners" 规则换算：
 *   - 0deg   → to top    → start(0.5,1) end(0.5,0)
 *   - 90deg  → to right  → start(0,0.5) end(1,0.5)
 *   - 180deg → to bottom → start(0.5,0) end(0.5,1)
 *   - 160deg → 介于 to right(90) 与 to bottom(180) 之间
 */
function cssGradientPoints(angleDeg: number): { start: { x: number; y: number }; end: { x: number; y: number } } {
  const rad = (angleDeg * Math.PI) / 180;
  const dx = Math.sin(rad);
  const dy = -Math.cos(rad);
  /**
   * CSS 渐变线穿过盒心，长度 = |w·sin| + |h·cos|；
   * 由于 RN 坐标是归一化的，用「角点投影」近似：
   * 起止点取「盒心 ± 方向 × 半对角线（归一化）」。
   */
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  return {
    start: { x: 0.5 - ux * 0.5, y: 0.5 - uy * 0.5 },
    end: { x: 0.5 + ux * 0.5, y: 0.5 + uy * 0.5 },
  };
}

/* ------------------------------------------------------------------ *
 * 渐变文字（`background-clip: text` 的 RN 等价实现）
 * ------------------------------------------------------------------ */

/**
 * 渐变文字 —— 对应原型 `background-clip:text` + `-webkit-text-fill-color:transparent`
 *
 * 原型用例（`样式/components.css` L388 / L614 / L795）：
 *   `.ipo .logo{ color:transparent; background:var(--acg);
 *                -webkit-background-clip:text; background-clip:text; text-shadow:none;
 *                font-style:normal; letter-spacing:3px }`
 *   `#app:is([data-theme=gold],[data-theme=platinum]) .ipo .logo{
 *      background:linear-gradient(90deg,#9C7F4E,#F1D184,#9C7F4E); background-clip:text }`
 *
 * ⚠️ RN 的 `LinearGradient` + `color:'transparent'` **不成立**（透明字没有可被填充的形状）。
 * 必须用 `react-native-svg` 的 `<Text>` + `<LinearGradient>` + `<Mask>`，
 * 用「文字轮廓作为遮罩」把渐变裁切到字形内（见 0.4.2 能力对照表）。
 */
export function GradientText({
  children,
  colors: override,
  fontSize,
  fontWeight = '900',
  fontStyle,
  letterSpacing,
  width,
  height,
  style,
}: {
  children: string;
  /** 渐变色标（自左向右） */
  colors?: string[];
  fontSize: number;
  fontWeight?: '400' | '500' | '600' | '700' | '800' | '900';
  fontStyle?: 'normal' | 'italic';
  letterSpacing?: number;
  /** 文本框宽度（需足够容纳文字） */
  width: number;
  /** 文本框高度 */
  height: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors, name } = useTheme();
  /**
   * 鎏金 / 白金主题的金属渐变（原型 L614）：
   *   `linear-gradient(90deg,#9C7F4E,#F1D184,#9C7F4E)`
   */
  const metal = name === 'gold' || name === 'platinum';
  const grad =
    override ??
    (metal
      ? ['#9C7F4E', '#F1D184', '#9C7F4E']
      : [colors.ac, colors.ac2]);

  return (
    <View style={[{ width, height }, style]}>
      <Svg width={width} height={height}>
        <Defs>
          <SvgLinearGradient id="gradText" x1="0" y1="0" x2="1" y2="0">
            {grad.map((c, i) => (
              <Stop key={i} offset={i / (grad.length - 1)} stopColor={c} />
            ))}
          </SvgLinearGradient>
          <Mask id="gradTextMask">
            {/* 白色 = 显示渐变；黑色 = 隐藏 —— 用文字轮廓做遮罩 */}
            <SvgText
              x={0}
              y={fontSize}
              fontSize={fontSize}
              fontWeight={fontWeight}
              fontStyle={fontStyle}
              letterSpacing={letterSpacing}
              fill="#FFFFFF"
            >
              {children}
            </SvgText>
          </Mask>
        </Defs>
        <Rect
          x={0}
          y={0}
          width={width}
          height={height}
          fill="url(#gradText)"
          mask="url(#gradTextMask)"
        />
      </Svg>
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * .fhero —— 大数字汇总卡
 * ------------------------------------------------------------------ */

/**
 * 强调色渐变 —— 对应原型 `--acg: linear-gradient(90deg, var(--ac), var(--ac2))`
 *
 * 与 `HeroGradient`（`--hero`）不同：方向为水平 90°，只含强调色两档。
 * 用于 `.bub.me`（我的气泡）、`.cin button`（发送按钮）等。
 */
export function AccentGradient({
  style,
  children,
}: {
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <LinearGradient
      colors={[colors.ac, colors.ac2]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 0 }}
      style={style as StyleProp<ViewStyle>}
    >
      {children}
    </LinearGradient>
  );
}

export interface HeroStat {
  label: string;
  value: string;
  color?: string;
  /**
   * 涨跌语义 —— 决定文字色与是否加白色底片。
   *
   * 原型 `F.资产`（`index.html`）：
   *   `<span style="color:${pl>=0?'var(--up-l)':'var(--down-l)'}">…</span>`
   * —— 用**内联 style** 指定 `--up-l` / `--down-l`（浅色涨跌变体），
   *   **不是** `.u` / `.d` class → 故**不加**白色底片。
   *
   * 原型 `#app[data-theme=white] .fhero span[style*="--up-l"]{ color:var(--up)!important }`
   * —— 纯白主题下浅色涨跌变体会被覆盖回**深色** `--up` / `--down`。
   */
  tone?: 'up' | 'down';
}

export function HeroCard({
  label,
  value,
  valueSize,
  stats,
  /** 底部占比条：[{value, color}] 两段 */
  ratio,
  children,
  style,
}: {
  label: string;
  value: string;
  /** 主数字字号（默认 26） */
  valueSize?: number;
  /** 三格统计 */
  stats?: HeroStat[];
  /** 底部两段占比条 */
  ratio?: { value: number; color: string }[];
  children?: React.ReactNode;
  style?: ViewStyle;
}) {
  const { colors, fontScale, up, down, upLight, downLight } = useTheme();
  /**
   * 原型 `.fhero` 的文字色：
   *   白色主题 `#app[data-theme=white] .fhero{ color:#1B1F2A }`
   *   其余主题 `.fhero{ color:#fff }`
   *
   * ⚠️ 白色主题的字色是 **`#1B1F2A`**（头部墨色），**不是** body 正文色 `--t1`（`#222`）。
   */
  const light = colors.heroIsLight;
  const fg = light ? '#1B1F2A' : '#FFFFFF';
  const fgSoft = light ? '#1B1F2A' : 'rgba(255,255,255,0.75)';

  /**
   * 原型（components.css:1032-1034）：
   *   `#app .fhero .u, #app .fhero .d { background:rgba(255,255,255,.92); padding:0 6px;
   *                                border-radius:5px; display:inline-block; line-height:1.5 }`
   *   `#app[data-theme=white] .fhero .u, ... { background:none; padding:0 }`
   * 即涨跌色数值在深色 Hero 上带一块白色圆角底片（纯白主题下取消）。
   */
  const chipBg = light ? 'transparent' : 'rgba(255,255,255,0.92)';

  return (
    <HeroGradient
      angle={160}
      style={[
        st.hero,
        /**
         * 原型 `.fhero { box-shadow: 0 10px 24px -8px var(--glow) }`
         * 白色主题 `#app[data-theme=white] .fhero{ border:1px solid #EEF1F6; box-shadow:var(--sh1),var(--hl) }`
         *
         * ⚠️ 只用 `boxShadow`（不写 legacy `shadow*`，否则 RNW 会追加多余层）。
         */
        {
          borderWidth: light ? 1 : 0,
          borderColor: colors.heroBorder,
          boxShadow: light
            ? cardShadowCss(colors.isDark)
            : glowShadowCss(colors.glow, 10, 24, -8),
        },
        style,
      ]}
    >
      <GridTexture color={light ? '#000000' : '#FFFFFF'} opacity={light ? 0.03 : 0.07} />
      <View style={st.heroInner}>
        {/**
         * `.fhero>small` —— 12px / opacity .75
         *
         * ⚠️ **strut 行盒补偿**：
         * 原型 `.fhero>small` 是 **inline** 元素，父级 `.fhero` 的 font-size 是
         * 16px（默认）→ CSS 行盒高度由**父级 strut** 决定 = 24px，
         * 而不是 small 自身的 17px（12px 字号的 normal 行高）。
         *
         * RN 的 `<Text>` 是**独立块**，高度只由自身 font-size 决定 = 17px，
         * 直接渲染会比原型少 7px → 整块 hero 高度 142 vs 149。
         * 故显式写 `lineHeight: 24` 复刻行盒高度。
         */}
        <Text
          style={[
            st.heroLabel,
            { color: fg, opacity: 0.75, fontSize: 12 * fontScale, lineHeight: 24 },
          ]}
        >
          {label}
        </Text>

        {/**
         * `.fhero>b` —— 26px / 700 / margin 4px 0 12px
         * ⚠️ 原型 `<b class="num">` 带 `.num` → letter-spacing .2px + tabular-nums。
         */}
        <Text
          style={[
            st.heroValue,
            { color: fg, fontSize: (valueSize ?? 26) * fontScale },
            NUM_TEXT_STYLE,
          ]}
        >
          {value}
        </Text>

        {stats ? (
          /** `.frow3{ display:grid; grid-template-columns:repeat(3,1fr); gap:8px; font-size:13.5px; font-weight:600 }` */
          <View style={st.heroStats}>
            {stats.map((s) => {
              /**
               * 涨跌色数值加白色底片 —— 只针对原型里 `<b class="u|d">` 的写法。
               *
               * ⚠️ 原型 `F.资产` 的持仓盈亏用的是**内联 style**
               *   `style="color:var(--up-l)"`（**不是** `.u` class）→
               *   故**没有**白色底片，只是颜色更浅。
               */
              const isRiseFall = s.color === up || s.color === down;
              /**
               * `tone` —— 语义涨跌（原型内联 `var(--up-l)` / `var(--down-l)`）。
               *
               * 颜色规则：
               * - 纯白主题：`#app[data-theme=white] .fhero span[style*="--up-l"]{ color:var(--up)!important }`
               *   → 纯白主题下**回到深色** `--up` / `--down`。
               * - 其余主题：使用浅色变体 `--up-l` / `--down-l`。
               */
              const toneColor =
                s.tone === 'up'
                  ? light
                    ? up
                    : upLight
                  : s.tone === 'down'
                    ? light
                      ? down
                      : downLight
                    : undefined;
              const valueColor = toneColor ?? s.color ?? fg;
              return (
                <View key={s.label} style={st.heroStat}>
                  {/** `.frow3 small{ display:block; opacity:.7; font-size:11px; font-weight:400; margin-bottom:2px }` */}
                  <Text
                    style={[st.heroStatLabel, { color: fg, opacity: 0.7, fontSize: 11 * fontScale }]}
                  >
                    {s.label}
                  </Text>
                  <Text
                    style={[
                      st.heroStatValue,
                      {
                        color: valueColor,
                        fontSize: 13.5 * fontScale,
                        fontWeight: '600',
                      },
                      NUM_TEXT_STYLE,
                      isRiseFall && {
                        backgroundColor: chipBg,
                        borderRadius: 5,
                        paddingHorizontal: light ? 0 : 6,
                        lineHeight: 20,
                        overflow: 'hidden',
                      },
                    ]}
                  >
                    {s.value}
                  </Text>
                </View>
              );
            })}
          </View>
        ) : null}

        {children}

        {ratio ? (
          <View
            style={[
              st.ratioBar,
              { backgroundColor: light ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.2)' },
            ]}
          >
            {ratio.map((r, i) => (
              <View
                key={i}
                style={{ flex: Math.max(r.value, 0.001), height: '100%', backgroundColor: r.color }}
              />
            ))}
          </View>
        ) : null}
      </View>
    </HeroGradient>
  );
}

/* ------------------------------------------------------------------ *
 * .fact —— 四宫格快捷按钮
 * ------------------------------------------------------------------ */

export function ActionGrid({
  items,
  columns = 4,
}: {
  items: { label: string; onPress: () => void }[];
  columns?: number;
}) {
  const { colors, fontScale } = useTheme();
  /**
   * 原型 `.fact { display:grid; grid-template-columns:repeat(4,1fr); gap:8px; margin:10px 12px 0 }`
   *   `.fact button { height:40px; border-radius:12px; background:#fff; font-size:12.5px;
   *                   color:var(--ink); font-weight:500; box-shadow:var(--sh1),var(--hl) }`
   *
   * RN 用「按行分组 + 行内 flex:1」模拟 CSS Grid：
   *   每行内 gap:8px，各项 flex:1 → 实际宽度 = (容器宽 - 8*(n-1)) / n，与 grid 完全一致。
   */
  const rows: { label: string; onPress: () => void }[][] = [];
  for (let i = 0; i < items.length; i += columns) {
    rows.push(items.slice(i, i + columns));
  }

  return (
    <View style={st.fact}>
      {rows.map((row, ri) => (
        <View
          key={ri}
          style={[st.factRow, ri > 0 && { marginTop: 8 }]}
        >
          {row.map((it) => (
            <ShiftPressable
              key={it.label}
              onPress={it.onPress}
              style={[
                st.factBtn,
                {
                  backgroundColor: colors.card,
                  /**
                   * ⚠️ 原型 `.fact button` **无描边** ——
                   *   立体感完全来自 `box-shadow: var(--sh1), var(--hl)`。
                   *   且 `--hl` 含 inset 高光 → RN legacy shadow 无法表达，
                   *   必须用 `boxShadow`（见 theme/shadows.ts）。
                   *
                   * ⚠️ **不可**同时写 legacy `shadow*` —— RNW 会把它们
                   *    转成 boxShadow 并追加，产生多余的复合阴影。
                   */
                  borderWidth: 0,
                  boxShadow: cardShadowCss(colors.isDark),
                },
              ]}
            >
              <Text
                style={{
                  /**
                   * ⚠️ 原型 `.fact button{ color:var(--ink) }`
                   * 但暗夜主题覆盖为：
                   *   `#app[data-theme=dark] :is(…,.fact button,…){ background:var(--card); color:var(--t1) }`
                   * → 暗色下用 `--t1`（`#E6EEFA`），浅色下用 `--ink`。
                   */
                  color: colors.isDark ? colors.t1 : colors.ink,
                  fontSize: 12.5 * fontScale,
                  fontWeight: '500',
                  /**
                   * ⚠️ 原型 `.fact button` 是 `<button>` → 默认 `text-align:center`。
                   *    RN 的 `<Text>` 默认 `start` → 必须显式写 `center`。
                   */
                  textAlign: 'center',
                }}
              >
                {it.label}
              </Text>
            </ShiftPressable>
          ))}
        </View>
      ))}
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * .fbtn —— 渐变主按钮（卡片内）
 * ------------------------------------------------------------------ */

export function GradientButton({
  label,
  onPress,
  ghost,
  disabled,
  style,
  /**
   * ⭐ **2026-11-14 用户反馈** —— 幽灵按钮的**底色**。
   *
   * 原型 `.fbtn.ghost{ background:transparent; ... }` —— 全透明。
   * ⇒ 在白色卡片上只剩一圈描边，视觉上「像没样式」（用户原话：
   *   「撤销认购和查询中签的按钮都是没有样式的，很难看」）。
   *
   * ⇒ 新增此参数：传 `colors.tint` 即可得到「浅底 + 描边」的次级按钮，
   *   不传则保持原型行为（透明）。
   */
  ghostBg,
}: {
  label: string;
  onPress?: () => void;
  /** 幽灵按钮（描边） */
  ghost?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
  /** 幽灵按钮底色（默认透明 = 原型行为） */
  ghostBg?: string;
}) {
  const { colors, fontScale } = useTheme();

  if (ghost) {
    /**
     * 原型 `.fbtn.ghost{ background:transparent; color:var(--ac); border:1px solid var(--ac);
     *                    box-shadow:none }`
     */
    return (
      <ShiftPressable
        onPress={disabled ? undefined : onPress}
        style={[
          st.fbtnWrap,
          st.fbtnGhost,
          {
            borderWidth: 1,
            borderColor: colors.ac,
            backgroundColor: ghostBg ?? 'transparent',
            opacity: disabled ? 0.45 : 1,
          },
          style,
        ]}
      >
        <Text style={[st.fbtnText, { color: colors.ac, fontSize: 14 * fontScale }]}>{label}</Text>
      </ShiftPressable>
    );
  }

  /**
   * 原型 `.fbtn{ display:block; width:100%; height:38px; margin-top:12px;
   *              border-radius:19px; background:var(--acg); color:#fff;
   *              font-size:14px; font-weight:500; box-shadow:0 6px 14px var(--glow) }`
   *
   * ⚠️ `--acg` 是 `linear-gradient(90deg, var(--ac), var(--ac2))` —— **水平**渐变。
   * ⚠️ 按钮文字必须**居中**（原型 `<button>` 默认 `text-align:center`）。
   */
  return (
    <ShiftPressable
      onPress={disabled ? undefined : onPress}
      style={[
        st.fbtnWrap,
        { opacity: disabled ? 0.45 : 1 },
        style,
      ]}
    >
      <LinearGradient
        colors={[colors.ac, colors.ac2]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={[
          st.fbtn,
          {
            /**
             * ⚠️ 只用 `boxShadow`（不写 legacy `shadow*`），
             *    否则 RNW 会把 legacy shadow 追加成多余的一层。
             */
            boxShadow: glowShadowCss(colors.glow, 6, 14),
          },
        ]}
      >
        <Text style={[st.fbtnText, { color: '#FFFFFF', fontSize: 14 * fontScale }]}>{label}</Text>
      </LinearGradient>
    </ShiftPressable>
  );
}

/* ------------------------------------------------------------------ *
 * .pbtn —— 渐变大按钮（页面级提交）
 * ------------------------------------------------------------------ */

export function PrimaryButton({
  label,
  onPress,
  disabled,
  style,
}: {
  label: string;
  onPress?: () => void;
  disabled?: boolean;
  style?: ViewStyle;
}) {
  const { colors, fontScale } = useTheme();
  return (
    <ShiftPressable
      onPress={disabled ? undefined : onPress}
      style={[
        st.pbtnWrap,
        { opacity: disabled ? 0.45 : 1 },
        style,
      ]}
    >
      {/* 原型 `.pbtn { background:var(--acg) }` —— 强调色水平渐变 */}
      <AccentGradient
        style={[
          st.pbtn,
          {
            /**
             * ⚠️ 原型 `.pbtn` 的阴影是**三层**（`index.html` L568）：
             *   `0 6px 14px var(--glow), inset 0 1px 0 rgba(255,255,255,.35),
             *    inset 0 -2px 0 rgba(0,0,0,.12)`
             * RN legacy shadow 无法表达 inset → 必须用 `boxShadow`。
             */
            boxShadow: shadowCss([
              { x: 0, y: 6, blur: 14, color: colors.glow },
              { x: 0, y: 1, blur: 0, color: 'rgba(255,255,255,0.35)', inset: true },
              { x: 0, y: -2, blur: 0, color: 'rgba(0,0,0,0.12)', inset: true },
            ]),
          },
        ]}
      >
        <Text style={{ color: '#FFFFFF', fontSize: 15.5 * fontScale, textAlign: 'center' }}>
          {label}
        </Text>
      </AccentGradient>
    </ShiftPressable>
  );
}

/* ------------------------------------------------------------------ *
 * 样式
 * ------------------------------------------------------------------ */

const st = StyleSheet.create({
  hero: {
    marginHorizontal: 12,
    marginTop: 12,
    borderRadius: 16,
    overflow: 'hidden',
    /**
     * 原型 `components.css` L629：`.fhero { box-shadow: 0 10px 24px -8px var(--glow) }`
     * —— 阴影色调取主题 `--glow`，运行时在 `HeroCard` 内按主题注入。
     *
     * ⚠️ **不要**在这里写 legacy `shadow*` / `elevation` ——
     *    Android 上 `elevation` 会渲染成系统黑色阴影（用户实测反馈），
     *    且 RNW 会把 legacy shadow 追加成多余一层。
     */
  },
  heroInner: { padding: 16 },
  /** `.fhero>small{opacity:.75;font-size:12px}` —— 行盒高度由 lineHeight:24 补齐 */
  heroLabel: {},
  /** `.fhero>b{display:block;font-size:26px;margin:4px 0 12px;font-weight:700}` */
  heroValue: { fontWeight: '700', marginTop: 4, marginBottom: 12 },
  /** `.frow3{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;font-size:13.5px;font-weight:600}` */
  heroStats: { flexDirection: 'row', gap: 8 },
  /**
   * ⚠️ grid 的 `1fr` 列在 CSS 里是「列间距 8px 之外的等分」，
   *    即列宽 = (W - gap*(n-1)) / n。
   *    RN 的 `flex:1` 不扣除 gap —— 故必须显式给 `paddingRight: gap/n`，
   *    让每个 item 的**内容盒**宽度 = CSS 的列宽。
   *
   *    实测（原型 white，大宗交易）：容器 332px、gap 8px → 列宽 105.33px；
   *    RN 若用 flex:1 会得到 111.33px → 每列多 6px，第二列 x 偏移 +3px。
   */
  heroStat: { flex: 1, paddingRight: 8 / 3 },
  /**
   * `.frow3 small{display:block;opacity:.7;font-size:11px;font-weight:400;margin-bottom:2px}`
   *
   * ⚠️ `letter-spacing: .2px` 来自 `.frow3`（`样式/components.css` L630），
   *    CSS 中会被 `small` 继承；RN 不继承 → 必须显式写上。
   */
  heroStatLabel: { marginBottom: 2, fontWeight: '400', letterSpacing: 0.2 },
  heroStatValue: { fontWeight: '600' },
  ratioBar: {
    flexDirection: 'row',
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    marginTop: 14,
  },

  /** 原型 `.fact { display:grid; grid-template-columns:repeat(4,1fr); gap:8px; margin:10px 12px 0 }` */
  fact: { marginHorizontal: 12, marginTop: 10 },
  /** 每一行：行内 gap 8px，各项 flex:1（等价 CSS Grid 的 `repeat(4,1fr)` + gap） */
  factRow: { flexDirection: 'row', gap: 8 },
  /** 原型 `.fact button { height:40px; border-radius:12px; font-size:12.5px; font-weight:500 }` */
  factBtn: {
    flex: 1,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },

  /** `.fbtn{margin-top:12px}` */
  fbtnWrap: { marginTop: 12 },
  /**
   * `.fbtn{display:block;width:100%;height:38px;margin-top:12px;border-radius:19px;
   *        background:var(--acg);color:#fff;font-size:14px;font-weight:500;
   *        box-shadow:0 6px 14px var(--glow)}`
   *
   * ⚠️ 文字必须居中 —— 原型 `<button>` 的默认 `text-align:center`。
   */
  fbtn: {
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** `.fbtn` 文字：14px / 500 / 居中 */
  fbtnText: { fontWeight: '500', textAlign: 'center' },
  /**
   * 原型 `.fbtn.ghost{ background:transparent; color:var(--ac);
   *                    border:1px solid var(--ac); box-shadow:none }`
   *
   * ⚠️ `.fbtn.ghost` 只覆盖背景/文字/描边/阴影，
   *    **高度、圆角、居中仍继承 `.fbtn`** ——
   *    所以 ghost 按钮不能只写 `borderWidth/borderColor`，
   *    否则会退化成「无高度、无圆角、文字左对齐」的一行文字。
   */
  fbtnGhost: {
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },

  /** 原型 `.pbtn { display:block; margin:24px 16px; height:44px; width:calc(100% - 32px); border-radius:24px; font-size:15.5px }`
      注意 `border-radius:24px`（不是 22px）。 */
  pbtnWrap: { marginHorizontal: 16, marginTop: 24 },
  pbtn: {
    height: 44,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
