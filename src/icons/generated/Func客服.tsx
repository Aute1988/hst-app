/**
 * 自动生成，请勿手动修改。
 * 来源：图标/功能图标/客服.svg
 */
import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

export interface Func客服Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function Func客服({ size = 32, color = '#14171F', style }: Func客服Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      color={color}
      style={style}
    >
      
      <Path fill={'none'} stroke={'#14171F'} strokeWidth={3} strokeLinecap={'round'} strokeLinejoin={'round'} d={'M6 18v-3a10 10 0 0 1 20 0v3'}/><Path fill={'none'} stroke={'#0B7A4B'} strokeWidth={2.2} strokeLinecap={'round'} strokeLinejoin={'round'} d={'M25.5 26c0 2.4-2.8 3.4-6.5 3.4'}/><Rect x={3} y={16} width={7} height={10} rx={3} fill={'currentColor'}/><Rect x={22} y={16} width={7} height={10} rx={3} fill={'currentColor'}/><Circle fill={'#0B7A4B'} cx={17.5} cy={29.4} r={2}/>
    </Svg>
  );
}

export default Func客服;
