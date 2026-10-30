/**
 * 自动生成，请勿手动修改。
 * 来源：图标/功能图标/财报日历.svg
 */
import React from 'react';
import Svg, { Path, Rect } from 'react-native-svg';

export interface 财报日历Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 财报日历({ size = 32, color = '#14171F', style }: 财报日历Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      color={color}
      style={style}
    >
      
      <Rect x={4} y={6} width={24} height={22} rx={3} fill={'currentColor'}/><Rect fill={'#fff'} x={4} y={11.5} width={24} height={2}/><Rect fill={'#F4511E'} x={9} y={17} width={6.5} height={6.5} rx={1.4}/><Path fill={'none'} stroke={'#14171F'} strokeWidth={2.6} strokeLinecap={'round'} strokeLinejoin={'round'} d={'M10 3.5v5M22 3.5v5'}/>
    </Svg>
  );
}

export default 财报日历;
