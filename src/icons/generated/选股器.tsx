/**
 * 自动生成，请勿手动修改。
 * 来源：图标/功能图标/选股器.svg
 */
import React from 'react';
import Svg, { Path } from 'react-native-svg';

export interface 选股器Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 选股器({ size = 32, color = '#14171F', style }: 选股器Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      color={color}
      style={style}
    >
      
      <Path d={'M6 4h16v24H6z'}/><Path d={'M10 10h8M10 15h5'}/><Path d={'M17 18h10l-4 5v4l-2-1v-3z'} fill={'#F5A623'} stroke={'#333'}/>
    </Svg>
  );
}

export default 选股器;
