/**
 * 自动生成，请勿手动修改。
 * 来源：图标/功能图标/资金转换.svg
 */
import React from 'react';
import Svg, { Path } from 'react-native-svg';

export interface 资金转换Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 资金转换({ size = 32, color = '#14171F', style }: 资金转换Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      color={color}
      style={style}
    >
      
      <Path fill={'none'} stroke={'#14171F'} strokeWidth={3.2} strokeLinecap={'round'} strokeLinejoin={'round'} d={'M5 11.5h20.5l-5-5'}/><Path fill={'none'} stroke={'#F4511E'} strokeWidth={3.2} strokeLinecap={'round'} strokeLinejoin={'round'} d={'M27 20.5H6.5l5 5'}/>
    </Svg>
  );
}

export default 资金转换;
