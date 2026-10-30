/**
 * 自动生成，请勿手动修改。
 * 来源：图标/功能图标/财报中心.svg
 */
import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

export interface 财报中心Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 财报中心({ size = 32, color = '#14171F', style }: 财报中心Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      color={color}
      style={style}
    >
      
      <Path d={'M6 4h13.5L26 10.5V26a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z'} fill={'currentColor'}/><Path fill={'none'} stroke={'#fff'} strokeWidth={2} strokeLinecap={'round'} strokeLinejoin={'round'} d={'M8.5 11h8M8.5 15.5h5.5'}/><Path fill={'#fff'} d={'M21 22v-4.2a4.2 4.2 0 0 1 4.2 4.2z'}/><Circle fill={'#F4511E'} stroke={'#fff'} strokeWidth={1.8} cx={21} cy={22} r={6}/>
    </Svg>
  );
}

export default 财报中心;
