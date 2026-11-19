/**
 * 自动生成，请勿手动修改。
 * 来源：图标/底部导航/自选_未选中.svg
 */
import React from 'react';
import Svg, { Path } from 'react-native-svg';

export interface 自选_未选中Props {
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

export function 自选_未选中({
  size = 32,
  width,
  height,
  color = '#14171F',
  style,
}: 自选_未选中Props) {
  const w = width ?? size;
  const h = height ?? size;
  return (
    <Svg
      width={w}
      height={h}
      viewBox="0 0 32 32"
      fill="none"
      color={color}
      style={style}
    >
      
      <Path d={'M16 2 28.5 9v14L16 30 3.5 23V9z'} fill={color}/><Path d={'m16 9.5 2 4.2 4.5.5-3.4 3 1 4.5-4.1-2.4-4 2.4 1-4.5-3.4-3 4.5-.5z'} fill={'none'} stroke={'#fff'} strokeWidth={1.6} strokeLinejoin={'round'}/>
    </Svg>
  );
}

export default 自选_未选中;
