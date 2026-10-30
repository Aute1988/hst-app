/**
 * 自动生成，请勿手动修改。
 * 来源：图标/功能图标/邀请.svg
 */
import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

export interface 邀请Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 邀请({ size = 32, color = '#14171F', style }: 邀请Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      color={color}
      style={style}
    >
      
      <Circle cx={12} cy={10} r={5.5} fill={'currentColor'}/><Path d={'M2 27.5c0-6 4.5-9.5 10-9.5s10 3.5 10 9.5z'} fill={'currentColor'}/><Path fill={'none'} stroke={'#F4511E'} strokeWidth={3} strokeLinecap={'round'} strokeLinejoin={'round'} d={'M25.5 9.5v10M20.5 14.5h10'}/>
    </Svg>
  );
}

export default 邀请;
