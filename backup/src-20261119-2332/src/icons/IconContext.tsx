/**
 * 图标语义色上下文 —— 对应原型 `#app{--icink;--icr;--icg;--icw}`
 * （`样式/design-tokens.css` L36-38）
 *
 * 原型 `.ic2` 的类语义：
 *   .a1  fill   var(--icr)
 *   .a2  fill   var(--icg)
 *   .w   fill   var(--icw)
 *   .ring stroke var(--icw)
 *   .sw  stroke var(--icw)
 *   .s   stroke currentColor (= --icink)
 *   .sa1 stroke var(--icr)
 *   .sa2 stroke var(--icg)
 *
 * 生成的图标组件通过 `useIconSemantics()` 取值 —— 不再把颜色烘焙为字面量，
 * 保证 5 套主题（尤其暗夜 / 鎏金）下图标配色与原型一致。
 */
import React, { createContext, useContext } from 'react';
import { useTheme } from '../theme/ThemeContext';

export interface IconSemantics {
  /** `--icink`：currentColor 描边色 */
  icInk: string;
  /** `--icr`：语义红 */
  icR: string;
  /** `--icg`：语义绿 */
  icG: string;
  /** `--icw`：语义白 */
  icW: string;
}

const IconContext = createContext<IconSemantics>({
  icInk: '#14171F',
  icR: '#F4511E',
  icG: '#0B7A4B',
  icW: '#FFFFFF',
});

export function IconSemanticsProvider({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  const value: IconSemantics = {
    icInk: colors.icInk,
    icR: colors.icR,
    icG: colors.icG,
    icW: colors.icW,
  };
  return <IconContext.Provider value={value}>{children}</IconContext.Provider>;
}

export function useIconSemantics(): IconSemantics {
  return useContext(IconContext);
}
