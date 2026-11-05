/**
 * 自动生成，请勿手动修改。
 * 来源：图标/通用图标/palette.svg
 */
import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

export interface PaletteProps {
  /** 图标尺寸（正方形图标使用） */
  size?: number;
  /** 宽度（非正方形图标使用，优先级高于 size） */
  width?: number;
  /** 高度（非正方形图标使用，优先级高于 size） */
  height?: number;
  /**
   * 图标主色（currentColor 语义）。
   * 对应原型 `.ic2{color:var(--icink)}` —— 暗夜主题应为 #E8EDF5。
   * 留空则自动取主题令牌（--icink）。
   */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function Palette({
  size = 32,
  width,
  height,
  color = '#14171F',
  style,
}: PaletteProps) {
  const w = width ?? size;
  const h = height ?? size;
  return (
    <Svg
      width={w}
      height={h}
      viewBox="0 0 28 28"
      fill="none"
      stroke={color}
      strokeWidth="2"
      color={color}
      style={style}
    >
      
      <Path d={'M14 3a11 11 0 1 0 0 22c1.7 0 2.4-1.2 1.8-2.6-.6-1.5.3-3.1 2-3.1H21a4 4 0 0 0 4-4C25 8 20 3 14 3Z'}/><Circle cx={8.5} cy={13} r={1.6}/><Circle cx={12} cy={8.3} r={1.6}/><Circle cx={17.5} cy={8.8} r={1.6}/>
    </Svg>
  );
}

export default Palette;
