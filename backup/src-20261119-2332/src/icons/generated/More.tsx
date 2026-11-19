/**
 * 自动生成，请勿手动修改。
 * 来源：图标/通用图标/more.svg
 */
import React from 'react';
import Svg, { Path } from 'react-native-svg';

export interface MoreProps {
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

export function More({
  size = 32,
  width,
  height,
  color = '#14171F',
  style,
}: MoreProps) {
  const w = width ?? size;
  const h = height ?? size;
  return (
    <Svg
      width={w}
      height={h}
      viewBox="0 0 28 24"
      fill="none"
      color={color}
      style={style}
    >
      
      <Path d={'M2 7l7 5-7 5z'} fill={color}/><Path d={'M14 5h12M14 12h12M14 19h12'} stroke={color} strokeWidth={2}/>
    </Svg>
  );
}

export default More;
