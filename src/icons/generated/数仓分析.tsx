/**
 * 自动生成，请勿手动修改。
 * 来源：图标/功能图标/数仓分析.svg
 */
import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

export interface 数仓分析Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 数仓分析({ size = 32, color = '#14171F', style }: 数仓分析Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      color={color}
      style={style}
    >
      
      <Rect x={4} y={4} width={20} height={6} rx={3} fill={'currentColor'}/><Rect x={4} y={12} width={20} height={6} rx={3} fill={'currentColor'}/><Rect x={4} y={20} width={12} height={6} rx={3} fill={'currentColor'}/><Circle fill={'#0B7A4B'} stroke={'#fff'} strokeWidth={1.8} cx={23} cy={23} r={6.2}/><Path fill={'none'} stroke={'#fff'} strokeWidth={2} strokeLinecap={'round'} strokeLinejoin={'round'} d={'m20.3 23.1 1.9 1.9 3.4-3.6'}/>
    </Svg>
  );
}

export default 数仓分析;
