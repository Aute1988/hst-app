/**
 * 自动生成，请勿手动修改。
 * 来源：图标/通用图标/客服.svg
 */
import React from 'react';
import Svg, { Path, Rect } from 'react-native-svg';

export interface Common客服Props {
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

export function Common客服({
  size = 32,
  width,
  height,
  color = '#14171F',
  style,
}: Common客服Props) {
  const w = width ?? size;
  const h = height ?? size;
  return (
    <Svg
      width={w}
      height={h}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      color={color}
      style={style}
    >
      
      <Path d={'M4 13v-1a8 8 0 0 1 16 0v1'}/><Rect x={2.5} y={12.5} width={4.5} height={6.5} rx={1.8}/><Rect x={17} y={12.5} width={4.5} height={6.5} rx={1.8}/><Path d={'M19.5 19c0 1.9-2.2 2.6-5 2.6'}/>
    </Svg>
  );
}

export default Common客服;
