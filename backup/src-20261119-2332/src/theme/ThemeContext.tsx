import React, { createContext, useContext, useMemo, useCallback, useEffect, useState } from 'react';
import { Platform, Text, useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  THEMES,
  THEME_NAMES,
  GLOBAL_COLORS,
  FONT_SIZE_SCALE,
  FONT_SANS,
  FONT_FAMILY,
  type ThemeName,
  type ThemeColors,
  type RiseFallMode,
  type FontSizeLevel,
} from './tokens';

const STORAGE_KEY = 'hst.theme';

/**
 * ⚠️ **2026-11-14 实测接入** —— 把偏好同步到后端
 * `PUT /user/preferences`。
 *
 * 实测结论：
 *  - 后端**只接受**这 5 个字段：
 *    `theme` / `riseFall` / `fontSizeLevel` / `pushEnabled` / `liveRefreshEnabled`
 *  - 传别的字段 ⇒ `code=40001 没有可保存的偏好项`
 *  - GET 时 `pushEnabled` / `liveRefreshEnabled` 返回**字符串** `"1"` / `"0"`，
 *    PUT 时接受**布尔** ⇒ 读写方向不同（前端各自转换）
 *  - PUT 返回的是**布尔**形态，GET 返回**字符串**形态 ⇒ 以 PUT 返回为准刷新本地
 *
 * ⚠️ 未登录时后端返 `40100` ⇒ 静默忽略（不打扰用户）。
 * ⚠️ 本地 AsyncStorage 才是**主源**（离线可用），后端只是**同步副本**。
 */
async function syncPreferences(payload: {
  theme?: ThemeName;
  riseFall?: RiseFallMode;
  fontSizeLevel?: FontSizeLevel;
  pushEnabled?: boolean;
  liveRefreshEnabled?: boolean;
}): Promise<void> {
  try {
    // 动态 import 避免与 api 层产生循环依赖
    const api = await import('../api/user');
    await api.updatePreferences(payload);
  } catch {
    /* 未登录 / 网络失败 ⇒ 静默忽略（本地已有持久化） */
  }
}

export interface ThemeState {
  /** 当前主题名 */
  name: ThemeName;
  /** 当前主题色板 */
  colors: ThemeColors;
  /** 涨跌色（受红涨绿跌/绿涨红跌影响） */
  up: string;
  down: string;
  /**
   * 涨跌色的**浅色变体**（原型 `--up-l` / `--down-l`）。
   *
   * 原型 `样式/design-tokens.css` L2：
   *   `--up-l:#FF8A5C; --down-l:#3FA877`
   * L718（绿涨红跌模式）：
   *   `#app[data-updown=green]{ --up:#0B7A4B; --down:#F4511E;
   *                             --up-l:#3FA877; --down-l:#FF8A5C }`
   *
   * ⚠️ 必须跟随红涨绿跌开关一起对调，否则 `.fhero` 里的涨跌数值
   *    在绿涨模式下会显示错误的颜色。
   */
  upLight: string;
  downLight: string;
  /** 涨跌模式 */
  riseFall: RiseFallMode;
  /** 字号档位 */
  fontScale: number;
  fontSizeLevel: FontSizeLevel;
  /** 是否深色主题 */
  isDark: boolean;
  /** 一级页头部（`.hd`）前景色：浅色主题用深字，深色主题用白字 */
  headerFg: string;
  /** 是否已完成持久化偏好读取（用于避免主题闪烁） */
  hydrated: boolean;
  /** 切换主题 */
  setTheme: (name: ThemeName) => void;
  /** 轮换主题（头部调色板图标） */
  cycleTheme: () => void;
  /** 切换涨跌配色 */
  setRiseFall: (mode: RiseFallMode) => void;
  /** 设置字号档位 */
  setFontSizeLevel: (level: FontSizeLevel) => void;
}

const ThemeContext = createContext<ThemeState | null>(null);

interface PersistedTheme {
  name: ThemeName;
  riseFall: RiseFallMode;
  fontSizeLevel: FontSizeLevel;
}

/**
 * Web 端注入全局字体栈 —— 对应原型 `:root { --sans: ... }`。
 *
 * RNW 的 `Text` 会把 `font` 简写写进 class（`font: 14px -apple-system, ...`），
 * 不会继承父级的 `font-family`，因此必须用 `* { font-family: ... !important }` 全局覆盖。
 * Native 端由系统字体回退，无需处理。
 */
function useGlobalFontStack(): void {
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const style = document.createElement('style');
    style.setAttribute('data-hst-font', '1');
    style.textContent = `*, *::before, *::after { font-family: ${FONT_SANS} !important; }`;
    document.head.appendChild(style);
    return () => {
      style.remove();
    };
  }, []);
}

/**
 * Web 端禁用**橡皮筋回弹**（overscroll）—— 用户需求 3。
 *
 * 活动中心等内容不足一屏时，浏览器 / iOS 的 `ScrollView`
 * 可以一直往下拖出大片无数据的空白页。
 *
 * ⚠️ RNW 的 `ScrollView` 并没有实现 `bounces` / `overScrollMode`，
 *    因此只能通过 CSS `overscroll-behavior: none` 关闭回弹。
 *
 * ⚠️⚠️ **不能全局 `*` 生效**（用户反馈：市场页无法往下滑动）：
 *    RNW 的 `ScrollView` 是**两层嵌套**结构 ——
 *      外层 `View`（`overflow:auto`，真正滚动的节点）
 *      └ 内层 `contentContainer`（`View`，子节点）
 *    当 `overscroll-behavior: none` 命中**内层**时，
 *    浏览器会把它当作滚动链的边界（scroll chain 终止），
 *    外层因此拿不到滚动 ⇒ 整页 `scrollTop` 恒为 0。
 *
 *    实测（CDP，390×844）：移除该样式后市场页 `scrollTop` 0 → 300 → 600，
 *    滚轮与触摸滑动均恢复正常。
 *
 * ⇒ 正确做法：只对 **RNW ScrollView 的外层滚动节点** 生效。
 *   RNW 的外层节点带 `r-WebkitOverflowScrolling-*` class
 *   （来自 `ScrollView` 的 `commonStyle`），内层 contentContainer 不带，
 *   因此用这个 class 精确命中，不会误伤嵌套层。
 *
 *   ⚠️ 用 `[class*="r-WebkitOverflowScrolling-"]` 而不是写死 hash
 *      （`150rngu`）—— hash 由 RNW 内部生成，升级后会变，
 *      属性子串匹配可跨版本生效。
 *
 *   另外 `html / body` 也需要禁止回弹（避免整页橡皮筋），
 *   但它们不在滚动链内部，不影响子容器滚动。
 */
function useGlobalNoOverscroll(): void {
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const style = document.createElement('style');
    style.setAttribute('data-hst-overscroll', '1');
    style.textContent = `
      html, body {
        overscroll-behavior: none !important;
        overscroll-behavior-y: none !important;
      }
      /* 只命中 RNW ScrollView 的外层滚动节点（内层 contentContainer 不带此 class） */
      [class*="r-WebkitOverflowScrolling-"] {
        overscroll-behavior: none !important;
        overscroll-behavior-y: none !important;
      }
    `;
    document.head.appendChild(style);
    return () => {
      style.remove();
    };
  }, []);
}

/**
 * Web 端移除浏览器默认的**黄色聚焦框**（用户需求 6）。
 *
 * 原型所有输入框都没有 outline（CSS 里没有 `outline` 声明），
 * 但 RNW 的 `TextInput` 会渲染成真正的 `<input>`，
 * 浏览器聚焦时会画出默认的黄色高亮框（Chrome 的 `:focus-visible` 黄色描边）。
 *
 * ⇒ 全局注入 `outline: none`，一次性覆盖**所有**输入框
 *    （昵称、邮箱/密码登录、验证码、银行卡、USDT、账户中心等），
 *    避免逐个组件加 `outlineWidth: 0` 而漏掉。
 */
function useGlobalNoOutline(): void {
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const style = document.createElement('style');
    style.setAttribute('data-hst-outline', '1');
    style.textContent = `
      input, textarea, select, [contenteditable="true"] {
        outline: none !important;
        outline-offset: 0 !important;
      }
      input:focus, input:focus-visible, textarea:focus, textarea:focus-visible,
      select:focus, select:focus-visible, [contenteditable="true"]:focus,
      [contenteditable="true"]:focus-visible {
        outline: none !important;
        outline-offset: 0 !important;
        box-shadow: none !important;
      }
    `;
    document.head.appendChild(style);
    return () => {
      style.remove();
    };
  }, []);
}

/**
 * Native 端全局字体族注入 —— 对应原型 `:root { --sans: ... }`（规范 1.5 第 1 条）。
 *
 * RN Native 的 `Text` 默认字体为系统字体（iOS: San Francisco / Android: Roboto），
 * 原型则指定了含中文字体的完整栈。二者观感差异主要来自中文字形，
 * 故这里统一注入 `FONT_FAMILY`（iOS `System` / Android `sans-serif`）。
 *
 * 实现方式：通过 `Text.defaultProps` 全局生效，避免逐处设置 `fontFamily` 造成遗漏。
 * React 19 移除了「函数组件」的 `defaultProps` 支持，但 `React.forwardRef` 组件
 * （RN 的 `Text` 正是 forwardRef）仍然支持，故此处可行。
 * TS 的 `Text` 类型未暴露 `defaultProps`，需断言到宽松类型。
 */
function useNativeFontFamily(): void {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    // RN 的 `Text` 是 forwardRef 组件（仍支持 defaultProps），但 TS 类型未暴露该属性
    const Target = Text as unknown as { defaultProps?: Record<string, unknown> };
    const prev = Target.defaultProps;
    Target.defaultProps = {
      ...prev,
      style: [{ fontFamily: FONT_FAMILY }, prev?.style],
    };
    return () => {
      Target.defaultProps = prev;
    };
  }, []);
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  useGlobalFontStack();
  useGlobalNoOutline();
  useGlobalNoOverscroll();
  useNativeFontFamily();
  const [name, setName] = useState<ThemeName>('white');
  const [riseFall, setRiseFallState] = useState<RiseFallMode>('redUp');
  const [fontSizeLevel, setFontSizeLevelState] = useState<FontSizeLevel>('normal');
  const [hydrated, setHydrated] = useState(false);

  // 首次挂载：从 AsyncStorage 恢复用户偏好
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (!cancelled && raw) {
          const saved = JSON.parse(raw) as PersistedTheme;
          if (saved.name && THEME_NAMES.includes(saved.name)) setName(saved.name);
          if (saved.riseFall) setRiseFallState(saved.riseFall);
          if (saved.fontSizeLevel) setFontSizeLevelState(saved.fontSizeLevel);
        } else if (!cancelled && systemScheme === 'dark') {
          // 首次启动且系统为深色时，跟随系统（原型默认纯白，故仅在无历史偏好时应用）
          setName('dark');
        }
      } catch {
        // 读取失败保持默认
      } finally {
        if (!cancelled) setHydrated(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [systemScheme]);

  const persist = useCallback((next: PersistedTheme) => {
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {
      // 持久化失败不阻塞 UI
    });
  }, []);

  /**
   * ⚠️ **2026-11-14 实测接入** —— 从后端拉偏好（`GET /user/preferences`）。
   *
   * 实测后端返回：
   * ```json
   * { "theme": "gold", "riseFall": "redUp", "fontSizeLevel": "large",
   *   "pushEnabled": "1", "liveRefreshEnabled": "1" }
   * ```
   * ⇒ 后端是**跨设备同步**的偏好副本。
   *
   * ⚠️ 优先级：**本地 AsyncStorage 优先**（离线可用、响应快），
   *   后端只在本地**没有**记录时用于首次同步 ⇒ 避免每次启动都被网络覆盖。
   * ⚠️ 未登录时后端返 `40100` ⇒ 静默忽略。
   */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        // 本地已有记录 ⇒ 本地优先，不再用后端覆盖
        if (raw) return;
        const api = await import('../api/user');
        const p = await api.fetchPreferences();
        if (cancelled || !p) return;
        const next: PersistedTheme = {
          name: THEME_NAMES.includes(p.theme as ThemeName) ? (p.theme as ThemeName) : name,
          riseFall:
            p.riseFall === 'greenUp' || p.riseFall === 'redUp'
              ? p.riseFall
              : riseFall,
          fontSizeLevel:
            p.fontSizeLevel === 'small' ||
            p.fontSizeLevel === 'normal' ||
            p.fontSizeLevel === 'large'
              ? p.fontSizeLevel
              : fontSizeLevel,
        };
        setName(next.name);
        setRiseFallState(next.riseFall);
        setFontSizeLevelState(next.fontSizeLevel);
        await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* 未登录 / 网络失败 ⇒ 保持本地默认 */
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * ⚠️ **2026-11-14 实测接入** —— 主题 / 涨跌色 / 字号同步到后端
   * `PUT /user/preferences`。
   *
   * 实测后端接受的可写字段（逐个 PUT 验证）：
   * ```
   * { theme: 'dark' }        → code=0 ✅
   * { riseFall: 'greenUp' }  → code=0 ✅
   * { fontSizeLevel: 'large' } → code=0 ✅
   * { pushEnabled: false }   → code=0 ✅
   * { liveRefreshEnabled: false } → code=0 ✅
   * { riseColor: 'red' }     → code=40001 「没有可保存的偏好项」❌（字段名不对）
   * ```
   * ⇒ 只有这 5 个字段可写，**其它字段一律 40001**。
   */
  const setTheme = useCallback(
    (next: ThemeName) => {
      setName(next);
      persist({ name: next, riseFall, fontSizeLevel });
      void syncPreferences({ theme: next });
    },
    [persist, riseFall, fontSizeLevel],
  );

  const cycleTheme = useCallback(() => {
    setName((prev) => {
      const idx = THEME_NAMES.indexOf(prev);
      const next = THEME_NAMES[(idx + 1) % THEME_NAMES.length];
      persist({ name: next, riseFall, fontSizeLevel });
      return next;
    });
  }, [persist, riseFall, fontSizeLevel]);

  const setRiseFall = useCallback(
    (mode: RiseFallMode) => {
      setRiseFallState(mode);
      persist({ name, riseFall: mode, fontSizeLevel });
      void syncPreferences({ riseFall: mode });
    },
    [persist, name, fontSizeLevel],
  );

  const setFontSizeLevel = useCallback(
    (level: FontSizeLevel) => {
      setFontSizeLevelState(level);
      persist({ name, riseFall, fontSizeLevel: level });
      void syncPreferences({ fontSizeLevel: level });
    },
    [persist, name, riseFall],
  );

  const value = useMemo<ThemeState>(() => {
    const colors = THEMES[name];
    // 红涨绿跌 <-> 绿涨红跌
    const up = riseFall === 'redUp' ? GLOBAL_COLORS.up : GLOBAL_COLORS.down;
    const down = riseFall === 'redUp' ? GLOBAL_COLORS.down : GLOBAL_COLORS.up;
    /**
     * ⚠️ 浅色涨跌变体（`--up-l` / `--down-l`）**也要跟着对调** ——
     * 原型 `components.css` L718：
     *   `#app[data-updown=green]{ --up:#0B7A4B; --down:#F4511E;
     *                             --up-l:#3FA877; --down-l:#FF8A5C }`
     */
    const upLight = riseFall === 'redUp' ? GLOBAL_COLORS.upLight : GLOBAL_COLORS.downLight;
    const downLight = riseFall === 'redUp' ? GLOBAL_COLORS.downLight : GLOBAL_COLORS.upLight;
    return {
      name,
      colors,
      up,
      down,
      upLight,
      downLight,
      riseFall,
      fontScale: FONT_SIZE_SCALE[fontSizeLevel],
      fontSizeLevel,
      isDark: colors.isDark,
      /**
       * 原型 `.hd` 在纯白 / 浅灰 / 白金主题下为浅底深字（`#1B1F2A`），其余为深底白字。
       * ⚠️ 这个色是**头部专用**，不是 body 正文色 `--t1`（`#222`）。
       */
      headerFg: colors.headerInk,
      hydrated,
      setTheme,
      cycleTheme,
      setRiseFall,
      setFontSizeLevel,
    };
  }, [name, riseFall, fontSizeLevel, hydrated, setTheme, cycleTheme, setRiseFall, setFontSizeLevel]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** 读取当前主题（必须在 ThemeProvider 内使用） */
export function useTheme(): ThemeState {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme 必须在 ThemeProvider 内使用');
  return ctx;
}

/**
 * 判断是否为「浅色头部」主题。
 * 原型中纯白 / 浅灰 / 白金三套主题的头部为浅底深字，其余为深底白字。
 */
export function useLightHeader(): boolean {
  const { name } = useTheme();
  return name === 'white' || name === 'gray' || name === 'platinum';
}

/**
 * 根据涨跌方向取色。
 * @param value 涨跌数值
 */
export function useRiseFallColor(value: number): string {
  const { up, down } = useTheme();
  if (value > 0.00001) return up;
  if (value < -0.00001) return down;
  return GLOBAL_COLORS.flat;
}
