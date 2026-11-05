/**
 * 自动生成，请勿手动修改。
 * 来源：图标/通用图标/显示密码.svg
 */
import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

export interface 显示密码Props {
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

export function 显示密码({
  size = 32,
  width,
  height,
  color = '#14171F',
  style,
}: 显示密码Props) {
  const w = width ?? size;
  const h = height ?? size;
  return (
    <Svg
      width={w}
      height={h}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      color={color}
      style={style}
    >
      
      <Path d={'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z'}/><Circle cx={12} cy={12} r={3}/>
    </Svg>
  );
}

export default 显示密码;
