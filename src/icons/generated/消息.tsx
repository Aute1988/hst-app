/**
 * 自动生成，请勿手动修改。
 * 来源：图标/功能图标/消息.svg
 */
import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

export interface 消息Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 消息({ size = 32, color = '#14171F', style }: 消息Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      color={color}
      style={style}
    >
      
      <Path d={'M4 9a3 3 0 0 1 3-3h17a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3H13l-6 5v-5a3 3 0 0 1-3-3z'} fill={'currentColor'}/><Path fill={'none'} stroke={'#fff'} strokeWidth={2} strokeLinecap={'round'} strokeLinejoin={'round'} d={'M9.5 12.5h12M9.5 16.5h7'}/><Circle fill={'#F4511E'} stroke={'#fff'} strokeWidth={1.8} cx={26} cy={7} r={4}/>
    </Svg>
  );
}

export default 消息;
