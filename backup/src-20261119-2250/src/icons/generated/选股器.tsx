/**
 * 自动生成，请勿手动修改。
 * 来源：图标/功能图标/选股器.svg
 */
import React from 'react';
import Svg, { Path } from 'react-native-svg';

export interface 选股器Props {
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

export function 选股器({
  size = 32,
  width,
  height,
  color = '#333',
  style,
}: 选股器Props) {
  const w = width ?? size;
  const h = height ?? size;
  return (
    <Svg
      width={w}
      height={h}
      viewBox="0 0 32 32"
      fill="none"
      stroke={color}
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      color={color}
      style={style}
    >
      
      <Path d={'M6 4h16v24H6z'}/><Path d={'M10 10h8M10 15h5'}/><Path d={'M17 18h10l-4 5v4l-2-1v-3z'} fill={'#F5A623'} stroke={'#333'}/>
    </Svg>
  );
}

export default 选股器;
