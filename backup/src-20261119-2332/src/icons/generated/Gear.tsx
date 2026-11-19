/**
 * 自动生成，请勿手动修改。
 * 来源：图标/通用图标/gear.svg
 */
import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

export interface GearProps {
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

export function Gear({
  size = 32,
  width,
  height,
  color = '#14171F',
  style,
}: GearProps) {
  const w = width ?? size;
  const h = height ?? size;
  return (
    <Svg
      width={w}
      height={h}
      viewBox="0 0 26 26"
      fill="none"
      stroke={color}
      strokeWidth="2"
      color={color}
      style={style}
    >
      
      <Path d={'M13 2.5 22 7.7v10.6L13 23.5 4 18.3V7.7z'} strokeLinejoin={'round'}/><Circle cx={13} cy={13} r={3.2}/>
    </Svg>
  );
}

export default Gear;
