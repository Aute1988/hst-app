/**
 * 自动生成，请勿手动修改。
 * 来源：图标/功能图标/盘前盘后榜.svg
 */
import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

export interface 盘前盘后榜Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 盘前盘后榜({ size = 32, color = '#14171F', style }: 盘前盘后榜Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      color={color}
      style={style}
    >
      
      <Circle cx={16} cy={16} r={11.5} fill={'currentColor'}/><Path fill={'#F4511E'} d={'M16 4.5a11.5 11.5 0 0 1 0 23z'}/><Path fill={'none'} stroke={'#fff'} strokeWidth={2.4} strokeLinecap={'round'} strokeLinejoin={'round'} d={'M16 9.5V16l4.2 3'}/>
    </Svg>
  );
}

export default 盘前盘后榜;
