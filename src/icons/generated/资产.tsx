/**
 * 自动生成，请勿手动修改。
 * 来源：图标/功能图标/资产.svg
 */
import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

export interface 资产Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 资产({ size = 32, color = '#14171F', style }: 资产Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      color={color}
      style={style}
    >
      
      <Path fill={'none'} stroke={'#14171F'} strokeWidth={2.6} strokeLinecap={'round'} strokeLinejoin={'round'} d={'M5 9.5V8a3 3 0 0 1 3-3h15v4.5'}/><Rect x={4} y={9} width={24} height={19} rx={3.5} fill={'currentColor'}/><Rect fill={'#F4511E'} x={18} y={15} width={10} height={7} rx={3.5}/><Circle fill={'#fff'} cx={21.8} cy={18.5} r={1.4}/>
    </Svg>
  );
}

export default 资产;
