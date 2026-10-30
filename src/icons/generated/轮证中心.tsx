/**
 * 自动生成，请勿手动修改。
 * 来源：图标/功能图标/轮证中心.svg
 */
import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

export interface 轮证中心Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 轮证中心({ size = 32, color = '#14171F', style }: 轮证中心Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      color={color}
      style={style}
    >
      
      <Path fill={'none'} stroke={'#14171F'} strokeWidth={3} strokeLinecap={'round'} strokeLinejoin={'round'} d={'M25.5 12.5A10 10 0 0 0 7.5 9.5M6.5 19.5a10 10 0 0 0 18 3'}/><Path fill={'none'} stroke={'#14171F'} strokeWidth={3} strokeLinecap={'round'} strokeLinejoin={'round'} d={'M5.5 4.5v5.5H11M26.5 27.5V22H21'}/><Circle fill={'#F4511E'} cx={16} cy={16} r={3.4}/>
    </Svg>
  );
}

export default 轮证中心;
