/**
 * 设计令牌（Design Tokens）
 *
 * 数据来源：`样式/design-tokens.css` 与 `index.html` 中的 `#app[data-theme=...]` 规则。
 * 设计原则：颜色、间距、字号全部收敛到此处，组件层禁止出现魔法色值。
 */
import type { TextStyle } from 'react-native';
import { Platform } from 'react-native';

/** 5 套主题标识（与原型 data-theme 一致） */
export type ThemeName = 'white' | 'gray' | 'gold' | 'dark' | 'platinum';

export const THEME_NAMES: ThemeName[] = ['white', 'gray', 'gold', 'dark', 'platinum'];

export const THEME_LABELS: Record<ThemeName, string> = {
  white: '纯白',
  gray: '浅灰',
  gold: '鎏金',
  dark: '暗夜',
  platinum: '白金',
};

/** 涨跌配色方案：红涨绿跌 / 绿涨红跌（设置页可对调） */
export type RiseFallMode = 'redUp' | 'greenUp';

export interface ThemeColors {
  /** 主题强调色 */
  ac: string;
  /** 强调色渐变末端色 */
  ac2: string;
  /** 深色前景（标题级文字） */
  ink: string;
  /** 浅色底纹 */
  tint: string;
  /** 页面背景 */
  bg: string;
  /** 卡片背景 */
  card: string;
  /**
   * 主文字（原型 `--t1`，body 正文色）
   * 浅色主题 = `#222`，暗色主题 = `#E6EEFA`。
   *
   * ⚠️ 原型的 `#1B1F2A` **不是** `--t1`，而是头部/导航专用色
   *    （`.hd-title` / `.nav` / `.tab.on` / `.tk em`）→ 见 `headerInk`。
   */
  t1: string;
  /**
   * 头部 / 导航前景色（原型 `#1B1F2A`）
   * - 浅色头部主题（white / gray / platinum）= `#1B1F2A`
   * - 深色头部主题（gold / dark）= `#FFFFFF`
   */
  headerInk: string;
  /** 次文字 */
  t2: string;
  /** 弱文字 */
  t3: string;
  /** 分割线 */
  line: string;
  /** 强调色光晕 */
  glow: string;
  /**
   * 头部渐变起始色
   * 原型 `--hd-bg`（index.html:340-352, 582-591）：
   *   white    : linear-gradient(180deg,#FFFFFF,#FFFFFF)   ← 纯白，无横向渐变
   *   gray     : linear-gradient(90deg,#F1F3F6,#DDE2E9)   ← 只有两段，55% 无中点
   *   gold     : linear-gradient(90deg,#17110A 0%,#4E3613 55%,#A87A2A 100%)
   *   dark     : linear-gradient(90deg,#050A16 0%,#0B1A3A 60%,#10306A 100%)
   *   platinum : linear-gradient(90deg,#FBFAF7 0%,#ECE8DF 55%,#D9D1C0 100%)
   */
  hdFrom: string;
  /**
   * 头部渐变中间色
   * `null` 表示该主题为两段渐变（无中点），此时 `hdMid` 不参与插值。
   */
  hdMid: string | null;
  /** 头部渐变结束色 */
  hdTo: string;
  /** 头部渐变中点位置（0~1），两段渐变时为 null */
  hdMidStop: number | null;
  /** Hero 渐变起始色 */
  heroFrom: string;
  /** Hero 渐变中间色 */
  heroMid: string;
  /** Hero 渐变结束色 */
  heroTo: string;
  /** Hero 渐变是否为浅色（纯白主题） */
  heroIsLight: boolean;
  /**
   * 头部（`.hd` / `.me-hd`）是否为浅色 —— 决定头部文字色。
   * white / gray / platinum = true；gold / dark = false。
   * （原型 L595-597 / L615）
   */
  hdIsLight: boolean;
  /** 卡片描边色（原型 `--hl` / 暗色 `rgba(255,255,255,.05)`） */
  cardBorder: string;
  /** `.chip` 未选中底色：浅色 `#F3F5F8` / 暗色 `#18223A` */
  chipBg: string;
  /** `.seg span` 未选中底色（= `var(--card)`） */
  segItemBg: string;
  /** 暗色专用次级底（`.ts-ob` `#121B30`） */
  darkSurface: string;
  /** `.hbar div` 轨道底色：浅色 `rgba(120,135,165,.08)` / 暗色 `#18223A` */
  hbarTrack: string;
  /**
   * 表格行分隔线色 —— 原型 `components.css` L642：
   *   `.tbl .tr{ ... border-top:1px solid rgba(120,135,165,.1) }`
   *   L653：`.frow{ ... border-top:1px solid rgba(120,135,165,.1) }`
   *   L686：`.msg{ ... border-top:1px solid rgba(120,135,165,.1) }`
   *   L970：`.fe-it{ border-top:1px solid rgba(120,135,165,.1) }`
   *   L999：`.tdh-r{ ... border-top:1px solid rgba(120,135,165,.1) }`
   *
   * ⚠️ RN 中若只写 `borderTopWidth` 而不给 `borderTopColor`，
   *    会渲染成**纯黑**实线（RN 默认 borderColor 为 black），在浅色卡片上极其突兀。
   */
  rowLine: string;
  /** 白色主题 `.fhero` 描边色 `#EEF1F6` */
  heroBorder: string;
  /**
   * 图标语义色 —— 对应原型 `样式/design-tokens.css` L36-38：
   *   `#app{--icink:#14171F;--icr:#F4511E;--icg:#0B7A4B;--icw:#FFFFFF}`
   *   `#app[data-theme=dark]{--icink:#E8EDF5;--icw:#0F1729}`
   *   `#app[data-theme=gold]{--icr:#E2502A;--icg:#0B7A4B}`
   */
  icInk: string;
  /** 语义红 `--icr` */
  icR: string;
  /** 语义绿 `--icg` */
  icG: string;
  /** 语义白 `--icw` */
  icW: string;
  /** 是否深色主题 */
  isDark: boolean;
}

/** 全局固定色：涨跌色不随主题变化，仅在设置中可对调 */
export const GLOBAL_COLORS = {
  up: '#F4511E',
  down: '#0B7A4B',
  upLight: '#FF8A5C',
  downLight: '#3FA877',
  flat: '#999999',
  orange: '#F5A623',
  orange2: '#FF7A00',
  blue: '#2F7BEA',
};

const base = {
  t2: '#666666',
  t3: '#999999',
};

/**
 * 图标语义色默认值 —— 对应原型 `#app{--icink:#14171F;--icr:#F4511E;--icg:#0B7A4B;--icw:#FFFFFF}`
 * （`样式/design-tokens.css` L36）
 */
const icBase = {
  icInk: '#14171F',
  icR: '#F4511E',
  icG: '#0B7A4B',
  icW: '#FFFFFF',
};

export const THEMES: Record<ThemeName, ThemeColors> = {
  white: {
    ac: '#1F2633',
    ac2: '#7D8799',
    ink: '#1F2633',
    tint: '#F3F4F6',
    bg: '#F6F7F9',
    card: '#FFFFFF',
    t1: '#222222',
    headerInk: '#1B1F2A',
    ...base,
    line: '#F0F0F0',
    glow: 'rgba(20,28,45,0.14)',
    hdFrom: '#FFFFFF',
    hdMid: null,
    hdTo: '#FFFFFF',
    hdMidStop: null,
    heroFrom: '#FFFFFF',
    heroMid: '#F6F7F9',
    heroTo: '#EDF0F4',
    heroIsLight: true,
    hdIsLight: true,
    cardBorder: 'rgba(255,255,255,0.6)',
    chipBg: '#F3F5F8',
    segItemBg: '#FFFFFF',
    darkSurface: '#121B30',
    hbarTrack: 'rgba(120,135,165,0.08)',
    rowLine: 'rgba(120,135,165,0.1)',
    heroBorder: '#EEF1F6',
    ...icBase,
    isDark: false,
  },
  gray: {
    ac: '#3E4757',
    ac2: '#8E99AB',
    ink: '#2B3240',
    tint: '#E9ECF1',
    bg: '#EDEFF3',
    card: '#FFFFFF',
    t1: '#222222',
    headerInk: '#1B1F2A',
    ...base,
    line: '#E6E9EF',
    glow: 'rgba(40,50,70,0.16)',
    hdFrom: '#F1F3F6',
    hdMid: null,
    hdTo: '#DDE2E9',
    hdMidStop: null,
    heroFrom: '#3E4757',
    heroMid: '#6C778A',
    heroTo: '#AEB7C5',
    heroIsLight: false,
    hdIsLight: true,
    cardBorder: 'rgba(255,255,255,0.6)',
    chipBg: '#F3F5F8',
    segItemBg: '#FFFFFF',
    darkSurface: '#121B30',
    hbarTrack: 'rgba(120,135,165,0.08)',
    rowLine: 'rgba(120,135,165,0.1)',
    heroBorder: '#EEF1F6',
    ...icBase,
    isDark: false,
  },
  gold: {
    ac: '#C08A2A',
    ac2: '#F1D184',
    ink: '#3B2A0E',
    tint: '#FBF3E2',
    bg: '#F7F4EE',
    card: '#FFFFFF',
    t1: '#222222',
    headerInk: '#FFFFFF',
    ...base,
    line: '#EFE7D6',
    glow: 'rgba(192,138,42,0.32)',
    hdFrom: '#17110A',
    hdMid: '#4E3613',
    hdTo: '#A87A2A',
    hdMidStop: 0.55,
    heroFrom: '#17110A',
    heroMid: '#5C4016',
    heroTo: '#D3A548',
    heroIsLight: false,
    hdIsLight: false,
    cardBorder: 'rgba(255,255,255,0.6)',
    chipBg: '#F3F5F8',
    segItemBg: '#FFFFFF',
    darkSurface: '#121B30',
    hbarTrack: 'rgba(120,135,165,0.08)',
    rowLine: 'rgba(120,135,165,0.1)',
    heroBorder: '#EEF1F6',
    ...icBase,
    // 鎏金主题 `--icr:#E2502A`（`design-tokens.css` L38）
    icR: '#E2502A',
    isDark: false,
  },
  dark: {
    ac: '#D4AF5F',
    ac2: '#3BE8FF',
    ink: '#CFE3FF',
    tint: 'rgba(59,232,255,0.08)',
    bg: '#070C18',
    card: '#0F1729',
    t1: '#E6EEFA',
    headerInk: '#FFFFFF',
    // 原型暗色主题下 `--t2`/`--t3` 仍为 `#666`/`#999`
    // （`design-tokens.css` L3 的 :root 定义，dark 只覆盖 --t1/--card/--line）
    t2: '#666666',
    t3: '#999999',
    line: '#1B2740',
    glow: 'rgba(59,232,255,0.45)',
    hdFrom: '#050A16',
    hdMid: '#0B1A3A',
    hdTo: '#10306A',
    hdMidStop: 0.6,
    heroFrom: '#050A16',
    heroMid: '#0B1A3A',
    heroTo: '#1A4FA8',
    heroIsLight: false,
    hdIsLight: false,
    cardBorder: 'rgba(255,255,255,0.05)',
    chipBg: '#18223A',
    segItemBg: '#0F1729',
    darkSurface: '#121B30',
    hbarTrack: '#18223A',
    rowLine: 'rgba(120,135,165,0.14)',
    heroBorder: '#EEF1F6',
    ...icBase,
    // 暗夜主题 `--icink:#E8EDF5;--icw:#0F1729`（`design-tokens.css` L37）
    icInk: '#E8EDF5',
    icW: '#0F1729',
    isDark: true,
  },
  platinum: {
    ac: '#9C7F4E',
    ac2: '#D8C292',
    ink: '#3A3226',
    tint: '#F4EFE5',
    bg: '#F5F4F1',
    card: '#FFFFFF',
    t1: '#222222',
    headerInk: '#1B1F2A',
    ...base,
    line: '#E8E2D6',
    glow: 'rgba(156,127,78,0.26)',
    hdFrom: '#FBFAF7',
    hdMid: '#ECE8DF',
    hdTo: '#D9D1C0',
    hdMidStop: 0.55,
    heroFrom: '#8A7246',
    heroMid: '#B79C69',
    heroTo: '#E6D6B0',
    heroIsLight: false,
    hdIsLight: true,
    cardBorder: 'rgba(255,255,255,0.6)',
    chipBg: '#F3F5F8',
    segItemBg: '#FFFFFF',
    darkSurface: '#121B30',
    hbarTrack: 'rgba(120,135,165,0.08)',
    rowLine: 'rgba(120,135,165,0.1)',
    heroBorder: '#EEF1F6',
    ...icBase,
    isDark: false,
  },
};

/** 字体大小档位（设置页：小 / 标准 / 大） */
export type FontSizeLevel = 'small' | 'normal' | 'large';

export const FONT_SIZE_SCALE: Record<FontSizeLevel, number> = {
  small: 0.92,
  normal: 1,
  large: 1.1,
};

/**
 * 全局字体栈 —— 严格对齐原型 `样式/design-tokens.css:2`
 *
 *   `--sans: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue",
 *            "PingFang SC", "HarmonyOS Sans SC", "Noto Sans SC",
 *            "Source Han Sans SC", "Microsoft YaHei", Arial, sans-serif`
 *
 * ⚠️ RNW 默认字体栈是
 *   `-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`
 *   —— 缺少所有中文字体（PingFang SC / Noto Sans SC …），
 *   导致中文字宽与原型相差 2~3px（实测「买 45.2%」46.5px → 49.3px）。
 *   Web 端通过注入全局 CSS 覆盖，Native 端由系统按同名字体回退。
 */
export const FONT_SANS =
  '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", "PingFang SC", ' +
  '"HarmonyOS Sans SC", "Noto Sans SC", "Source Han Sans SC", "Microsoft YaHei", Arial, sans-serif';

/**
 * Native 端全局字体族 —— 对应原型 `--sans`（规范 1.5 第 1 条）。
 *
 * 原型的字体栈包含多个中文字体（PingFang SC / HarmonyOS Sans SC / Noto Sans SC …），
 * 但 RN Native 端的 `fontFamily` 只接受**单个字体族名**（不支持 CSS 字体栈语法），
 * 因此：
 * - iOS：`System`（等价于 `-apple-system` / SF Pro Text，含苹方回退）；
 * - Android：`sans-serif`（系统默认无衬线族，回退到 Roboto / Noto Sans CJK）。
 *
 * 由 `ThemeProvider` 通过 `Text.defaultProps` 全局注入，
 * 使所有 `Text`（含未显式指定 `fontFamily` 的）都使用该字体族，
 * 保证与原型的无衬线观感一致。
 */
export const FONT_FAMILY = Platform.select({
  ios: 'System',
  android: 'sans-serif',
  default: 'System',
});

/**
 * 数字文本样式 —— 对应原型 `.num { letter-spacing:.2px; font-variant-numeric:tabular-nums }`
 * （`样式/components.css` L450、L625）。
 *
 * 原型的 `.num` 同时作用于价格、涨跌幅、金额、成交量等**所有数字文本**。
 * RN 中 `fontVariant: ['tabular-nums']` 已广泛使用，但普遍缺少 `letterSpacing: 0.2`。
 * 在此导出统一常量，避免逐处遗漏。
 */
export const NUM_TEXT_STYLE: TextStyle = {
  fontVariant: ['tabular-nums'],
  letterSpacing: 0.2,
};

/** 间距刻度（8pt 栅格） */
export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const RADIUS = {
  sm: 4,
  md: 8,
  lg: 12,
  card: 16,
  pill: 999,
} as const;

/** 字号刻度（原型收敛为 3 级字号 + 特殊场景） */
export const FONT_SIZE = {
  caption: 12,
  body: 14,
  bodyLg: 15,
  title: 17,
  titleLg: 18,
  headline: 22,
  display: 34,
} as const;
