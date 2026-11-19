/**
 * 自动生成，请勿手动修改。
 * 来源：图标/通用图标/phone.svg
 */
import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

export interface PhoneProps {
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

export function Phone({
  size = 32,
  width,
  height,
  color = '#14171F',
  style,
}: PhoneProps) {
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
      
      <Rect x={5} y={4} width={13} height={19} rx={2}/><Circle cx={11.5} cy={19} r={'.8'} fill={'#7B86A5'}/><Path d={'M21 3v6m0 0-2-2m2 2 2-2'} strokeLinecap={'round'}/>
    </Svg>
  );
}

export default Phone;
