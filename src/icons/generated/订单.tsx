/**
 * 自动生成，请勿手动修改。
 * 来源：图标/功能图标/订单.svg
 */
import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

export interface 订单Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 订单({ size = 32, color = '#14171F', style }: 订单Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      color={color}
      style={style}
    >
      
      <Rect x={5} y={5} width={19} height={23} rx={3} fill={'currentColor'}/><Rect stroke={'#fff'} strokeWidth={1.8} x={9.5} y={2.5} width={10} height={5} rx={1.6} fill={'currentColor'}/><Path fill={'none'} stroke={'#fff'} strokeWidth={2} strokeLinecap={'round'} strokeLinejoin={'round'} d={'M9.5 13h10M9.5 18h6'}/><Path fill={'none'} stroke={'#fff'} strokeWidth={2} strokeLinecap={'round'} strokeLinejoin={'round'} d={'m20.9 23.6 1.8 1.8 3.3-3.5'}/><Circle fill={'#0B7A4B'} stroke={'#fff'} strokeWidth={1.8} cx={23.5} cy={23.5} r={6}/>
    </Svg>
  );
}

export default 订单;
