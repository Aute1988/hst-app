/**
 * 自动生成，请勿手动修改。
 * 来源：图标/底部导航/资产_未选中.svg
 */
import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

export interface 资产_未选中Props {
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

export function 资产_未选中({
  size = 32,
  width,
  height,
  color = '#14171F',
  style,
}: 资产_未选中Props) {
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
      
      <Path d={'M6 9.5V8a3 3 0 0 1 3-3h14v4.5'} fill={'none'} stroke={color} strokeWidth={2.4} strokeLinecap={'round'}/><Rect x={4} y={9} width={24} height={19} rx={4} fill={color}/><Rect x={18} y={14.5} width={10} height={8} rx={4} fill={'#fff'}/><Circle cx={22} cy={18.5} r={1.7} fill={color}/>
    </Svg>
  );
}

export default 资产_未选中;
