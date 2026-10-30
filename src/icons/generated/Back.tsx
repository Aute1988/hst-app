/**
 * 自动生成，请勿手动修改。
 * 来源：图标/通用图标/back.svg
 */
import React from 'react';
import Svg, { Path } from 'react-native-svg';

export interface BackProps {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function Back({ size = 32, color = '#14171F', style }: BackProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      color={color}
      style={style}
    >
      
      <Path d={'m15 4-8 8 8 8'}/>
    </Svg>
  );
}

export default Back;
