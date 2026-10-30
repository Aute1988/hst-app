/**
 * 自动生成，请勿手动修改。
 * 来源：图标/功能图标/期权榜单.svg
 */
import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

export interface 期权榜单Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 期权榜单({ size = 32, color = '#14171F', style }: 期权榜单Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      color={color}
      style={style}
    >
      
      <Rect x={4} y={4} width={24} height={24} rx={5} fill={'currentColor'}/><Path fill={'none'} stroke={'#F4511E'} strokeWidth={2.6} strokeLinecap={'round'} strokeLinejoin={'round'} d={'M8.5 21.5l5-5 4 3 6-7.5'}/><Circle fill={'#0B7A4B'} cx={23.5} cy={12} r={2}/>
    </Svg>
  );
}

export default 期权榜单;
