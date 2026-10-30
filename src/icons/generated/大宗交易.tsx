/**
 * 自动生成，请勿手动修改。
 * 来源：图标/功能图标/大宗交易.svg
 */
import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

export interface 大宗交易Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 大宗交易({ size = 32, color = '#14171F', style }: 大宗交易Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      color={color}
      style={style}
    >
      
      <Circle fill={'none'} stroke={'#14171F'} strokeWidth={3.4} strokeLinecap={'round'} strokeLinejoin={'round'} cx={14} cy={14.5} r={9}/><Circle cx={14} cy={14.5} r={3} fill={'currentColor'}/><Rect fill={'#0B7A4B'} stroke={'#fff'} strokeWidth={1.8} x={19.5} y={17} width={9.5} height={12.5} rx={2.4}/><Path fill={'none'} stroke={'#fff'} strokeWidth={2} strokeLinecap={'round'} strokeLinejoin={'round'} d={'M24.2 19.8v6.6M21.8 24l2.4 2.4 2.4-2.4'}/>
    </Svg>
  );
}

export default 大宗交易;
