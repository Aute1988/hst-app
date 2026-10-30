/**
 * 自动生成，请勿手动修改。
 * 来源：图标/功能图标/战略配售.svg
 */
import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

export interface 战略配售Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 战略配售({ size = 32, color = '#14171F', style }: 战略配售Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      color={color}
      style={style}
    >
      
      <Path fill={'none'} stroke={'#14171F'} strokeWidth={2.6} strokeLinecap={'round'} strokeLinejoin={'round'} d={'M8.5 10h15l1.8 15.5a2 2 0 0 1-2 2.5H8.7a2 2 0 0 1-2-2.5z'}/><Path fill={'none'} stroke={'#14171F'} strokeWidth={2.6} strokeLinecap={'round'} strokeLinejoin={'round'} d={'M12 10V8a4 4 0 0 1 8 0v2'}/><Path fill={'none'} stroke={'#fff'} strokeWidth={2} strokeLinecap={'round'} strokeLinejoin={'round'} d={'m20.3 23.1 1.9 1.9 3.4-3.6'}/><Circle fill={'#0B7A4B'} stroke={'#fff'} strokeWidth={1.8} cx={23} cy={23} r={6.2}/>
    </Svg>
  );
}

export default 战略配售;
