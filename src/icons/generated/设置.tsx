/**
 * 自动生成，请勿手动修改。
 * 来源：图标/功能图标/设置.svg
 */
import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

export interface 设置Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 设置({ size = 32, color = '#14171F', style }: 设置Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      color={color}
      style={style}
    >
      
      <Path d={'M13.6 3h4.8l.8 3.6 2.6 1.5 3.5-1.1 2.4 4.2-2.7 2.5v3.6l2.7 2.5-2.4 4.2-3.5-1.1-2.6 1.5-.8 3.6h-4.8l-.8-3.6-2.6-1.5-3.5 1.1-2.4-4.2 2.7-2.5v-3.6L3.4 11.2l2.4-4.2 3.5 1.1 2.6-1.5z'} fill={'currentColor'}/><Circle fill={'#F4511E'} stroke={'#fff'} strokeWidth={1.8} cx={16} cy={16} r={4.2}/>
    </Svg>
  );
}

export default 设置;
