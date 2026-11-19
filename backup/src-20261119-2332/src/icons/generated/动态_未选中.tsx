/**
 * 自动生成，请勿手动修改。
 * 来源：图标/底部导航/动态_未选中.svg
 */
import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

export interface 动态_未选中Props {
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

export function 动态_未选中({
  size = 32,
  width,
  height,
  color = '#14171F',
  style,
}: 动态_未选中Props) {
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
      
      <Circle cx={16} cy={16} r={13.5} fill={color}/><Path d={'M21.5 13.5A6 6 0 1 0 22 17'} fill={'none'} stroke={'#fff'} strokeWidth={2.4} strokeLinecap={'round'}/><Path d={'M22.5 9.5v4.6h-4.6'} fill={'none'} stroke={'#fff'} strokeWidth={2.4} strokeLinecap={'round'} strokeLinejoin={'round'}/>
    </Svg>
  );
}

export default 动态_未选中;
