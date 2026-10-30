/**
 * 自动生成，请勿手动修改。
 * 来源：图标/功能图标/资金流向.svg
 */
import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

export interface 资金流向Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 资金流向({ size = 32, color = '#14171F', style }: 资金流向Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      color={color}
      style={style}
    >
      
      <Circle cx={13} cy={15} r={10} fill={'currentColor'}/><Path fill={'none'} stroke={'#fff'} strokeWidth={2} strokeLinecap={'round'} strokeLinejoin={'round'} d={'M9.7 10.3 13 13.6l3.3-3.3M13 13.6v7M9.6 15.6h6.8M9.6 18.6h6.8'}/><Path fill={'none'} stroke={'#0B7A4B'} strokeWidth={2.6} strokeLinecap={'round'} strokeLinejoin={'round'} d={'M26.5 9v15M23 20.5l3.5 3.5 3.5-3.5'}/>
    </Svg>
  );
}

export default 资金流向;
