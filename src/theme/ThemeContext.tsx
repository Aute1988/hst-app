import React, { createContext, useContext, useMemo, useCallback, useEffect, useState } from 'react';
import { useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  THEMES,
  THEME_NAMES,
  GLOBAL_COLORS,
  FONT_SIZE_SCALE,
  type ThemeName,
  type ThemeColors,
  type RiseFallMode,
  type FontSizeLevel,
} from './tokens';

const STORAGE_KEY = 'hst.theme';

export interface ThemeState {
  /** 当前主题名 */
  name: ThemeName;
  /** 当前主题色板 */
  colors: ThemeColors;
  /** 涨跌色（受红涨绿跌/绿涨红跌影响） */
  up: string;
  down: string;
  /** 涨跌模式 */
  riseFall: RiseFallMode;
  /** 字号档位 */
  fontScale: number;
  fontSizeLevel: FontSizeLevel;
  /** 是否深色主题 */
  isDark: boolean;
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

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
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

  const setTheme = useCallback(
    (next: ThemeName) => {
      setName(next);
      persist({ name: next, riseFall, fontSizeLevel });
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
    },
    [persist, name, fontSizeLevel],
  );

  const setFontSizeLevel = useCallback(
    (level: FontSizeLevel) => {
      setFontSizeLevelState(level);
      persist({ name, riseFall, fontSizeLevel: level });
    },
    [persist, name, riseFall],
  );

  const value = useMemo<ThemeState>(() => {
    const colors = THEMES[name];
    // 红涨绿跌 <-> 绿涨红跌
    const up = riseFall === 'redUp' ? GLOBAL_COLORS.up : GLOBAL_COLORS.down;
    const down = riseFall === 'redUp' ? GLOBAL_COLORS.down : GLOBAL_COLORS.up;
    return {
      name,
      colors,
      up,
      down,
      riseFall,
      fontScale: FONT_SIZE_SCALE[fontSizeLevel],
      fontSizeLevel,
      isDark: colors.isDark,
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
 * 根据涨跌方向取色。
 * @param value 涨跌数值
 */
export function useRiseFallColor(value: number): string {
  const { up, down } = useTheme();
  if (value > 0.00001) return up;
  if (value < -0.00001) return down;
  return GLOBAL_COLORS.flat;
}
