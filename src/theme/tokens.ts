/**
 * 设计令牌（Design Tokens）
 *
 * 数据来源：`样式/design-tokens.css` 与 `index.html` 中的 `#app[data-theme=...]` 规则。
 * 设计原则：颜色、间距、字号全部收敛到此处，组件层禁止出现魔法色值。
 */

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
  /** 主文字 */
  t1: string;
  /** 次文字 */
  t2: string;
  /** 弱文字 */
  t3: string;
  /** 分割线 */
  line: string;
  /** 强调色光晕 */
  glow: string;
  /** 头部渐变起始色 */
  hdFrom: string;
  /** 头部渐变中间色 */
  hdMid: string;
  /** 头部渐变结束色 */
  hdTo: string;
  /** Hero 渐变起始色 */
  heroFrom: string;
  /** Hero 渐变中间色 */
  heroMid: string;
  /** Hero 渐变结束色 */
  heroTo: string;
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

export const THEMES: Record<ThemeName, ThemeColors> = {
  white: {
    ac: '#1F2633',
    ac2: '#7D8799',
    ink: '#1F2633',
    tint: '#F3F4F6',
    bg: '#F6F7F9',
    card: '#FFFFFF',
    t1: '#1B1F2A',
    ...base,
    line: '#F0F0F0',
    glow: 'rgba(20,28,45,0.14)',
    hdFrom: '#FFFFFF',
    hdMid: '#FFFFFF',
    hdTo: '#FFFFFF',
    heroFrom: '#1F2633',
    heroMid: '#3A4253',
    heroTo: '#6B7487',
    isDark: false,
  },
  gray: {
    ac: '#3E4757',
    ac2: '#8E99AB',
    ink: '#2B3240',
    tint: '#E9ECF1',
    bg: '#EDEFF3',
    card: '#FFFFFF',
    t1: '#1B1F2A',
    ...base,
    line: '#E6E9EF',
    glow: 'rgba(40,50,70,0.16)',
    hdFrom: '#F1F3F6',
    hdMid: '#E7EAEF',
    hdTo: '#DDE2E9',
    heroFrom: '#3E4757',
    heroMid: '#6C778A',
    heroTo: '#AEB7C5',
    isDark: false,
  },
  gold: {
    ac: '#C08A2A',
    ac2: '#F1D184',
    ink: '#3B2A0E',
    tint: '#FBF3E2',
    bg: '#F7F4EE',
    card: '#FFFFFF',
    t1: '#2A2013',
    ...base,
    line: '#EFE7D6',
    glow: 'rgba(192,138,42,0.32)',
    hdFrom: '#17110A',
    hdMid: '#4E3613',
    hdTo: '#A87A2A',
    heroFrom: '#17110A',
    heroMid: '#5C4016',
    heroTo: '#D3A548',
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
    t2: '#9AA8C2',
    t3: '#6B7891',
    line: '#1B2740',
    glow: 'rgba(59,232,255,0.45)',
    hdFrom: '#050A16',
    hdMid: '#0B1A3A',
    hdTo: '#10306A',
    heroFrom: '#050A16',
    heroMid: '#0B1A3A',
    heroTo: '#1A4FA8',
    isDark: true,
  },
  platinum: {
    ac: '#9C7F4E',
    ac2: '#D8C292',
    ink: '#3A3226',
    tint: '#F4EFE5',
    bg: '#F5F4F1',
    card: '#FFFFFF',
    t1: '#2C2820',
    ...base,
    line: '#E8E2D6',
    glow: 'rgba(156,127,78,0.26)',
    hdFrom: '#FBFAF7',
    hdMid: '#ECE8DF',
    hdTo: '#D9D1C0',
    heroFrom: '#8A7246',
    heroMid: '#B79C69',
    heroTo: '#E6D6B0',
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
