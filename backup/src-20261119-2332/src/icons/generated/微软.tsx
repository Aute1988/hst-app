/**
 * 自动生成，请勿手动修改。
 * 来源：图标/Logo/微软.svg
 */
import React from 'react';
import Svg, { Circle, ClipPath, G, Rect } from 'react-native-svg';

export interface 微软Props {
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

export function 微软({
  size = 32,
  width,
  height,
  color = '#14171F',
  style,
}: 微软Props) {
  const w = width ?? size;
  const h = height ?? size;
  return (
    <Svg
      width={w}
      height={h}
      viewBox="0 0 36 36"
      fill="none"
      color={color}
      style={style}
    >
      <ClipPath id="cc"><Circle cx={18} cy={18} r={18}/></ClipPath>
      <G clipPath={'url(#cc)'}><Rect width={18} height={18} fill={'#F25022'}/><Rect x={18} width={18} height={18} fill={'#7FBA00'}/><Rect y={18} width={18} height={18} fill={'#00A4EF'}/><Rect x={18} y={18} width={18} height={18} fill={'#FFB900'}/></G>
    </Svg>
  );
}

export default 微软;
