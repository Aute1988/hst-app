/**
 * 自动生成，请勿手动修改。
 * 来源：图标/功能图标/账户中心.svg
 */
import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

export interface 账户中心Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 账户中心({ size = 32, color = '#14171F', style }: 账户中心Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      color={color}
      style={style}
    >
      
      <Circle cx={13} cy={9.5} r={5.5} fill={'currentColor'}/><Circle fill={'#F4511E'} stroke={'#fff'} strokeWidth={1.8} cx={24} cy={23} r={6.4}/><Circle fill={'#fff'} cx={24} cy={23} r={2}/><Path d={'M3 27c0-6 4.5-9.5 10-9.5 2 0 3.9.5 5.4 1.3'} fill={'currentColor'}/><Path d={'M3 27c0-6 4.5-9.5 10-9.5s7 2 7 2V27z'} fill={'currentColor'}/><Path fill={'none'} stroke={'#fff'} strokeWidth={1.8} strokeLinecap={'round'} strokeLinejoin={'round'} d={'M24 18.6v1.4M24 26v1.4M19.6 23H21M27 23h1.4'}/>
    </Svg>
  );
}

export default 账户中心;
