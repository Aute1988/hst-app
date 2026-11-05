/**
 * 自动生成，请勿手动修改。
 * 来源：图标/通用图标/隐藏密码.svg
 */
import React from 'react';
import Svg, { Path } from 'react-native-svg';

export interface 隐藏密码Props {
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

export function 隐藏密码({
  size = 32,
  width,
  height,
  color = '#14171F',
  style,
}: 隐藏密码Props) {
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
      
      <Path d={'M10.6 5.1A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.2M6.6 6.6C3.7 8.4 2 12 2 12s3.6 7 10 7c1.9 0 3.6-.6 5-1.5'}/><Path d={'M9.9 9.9a3 3 0 0 0 4.2 4.2'}/><Path d={'M3 3l18 18'}/>
    </Svg>
  );
}

export default 隐藏密码;
