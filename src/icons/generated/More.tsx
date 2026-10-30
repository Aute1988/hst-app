/**
 * 自动生成，请勿手动修改。
 * 来源：图标/通用图标/more.svg
 */
import React from 'react';
import Svg, { Path } from 'react-native-svg';

export interface MoreProps {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function More({ size = 32, color = '#14171F', style }: MoreProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 28 24"
      fill="none"
      color={color}
      style={style}
    >
      
      <Path d={'M2 7l7 5-7 5z'} fill={'#333'}/><Path d={'M14 5h12M14 12h12M14 19h12'} stroke={'#333'} strokeWidth={2}/>
    </Svg>
  );
}

export default More;
