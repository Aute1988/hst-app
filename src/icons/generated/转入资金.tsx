/**
 * 自动生成，请勿手动修改。
 * 来源：图标/功能图标/转入资金.svg
 */
import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

export interface 转入资金Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 转入资金({ size = 32, color = '#14171F', style }: 转入资金Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      color={color}
      style={style}
    >
      
      <Rect x={3} y={7} width={22} height={16} rx={3} fill={'currentColor'}/><Rect fill={'#fff'} x={3} y={11} width={22} height={3}/><Circle fill={'#F4511E'} stroke={'#fff'} strokeWidth={1.8} cx={24} cy={23} r={6.2}/><Path fill={'none'} stroke={'#fff'} strokeWidth={2} strokeLinecap={'round'} strokeLinejoin={'round'} d={'M24 19.8v6.2M21.5 23.6l2.5 2.5 2.5-2.5'}/>
    </Svg>
  );
}

export default 转入资金;
