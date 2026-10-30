/**
 * 自动生成，请勿手动修改。
 * 来源：图标/通用图标/palette.svg
 */
import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

export interface PaletteProps {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function Palette({ size = 32, color = '#14171F', style }: PaletteProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      color={color}
      style={style}
    >
      
      <Path d={'M14 3a11 11 0 1 0 0 22c1.7 0 2.4-1.2 1.8-2.6-.6-1.5.3-3.1 2-3.1H21a4 4 0 0 0 4-4C25 8 20 3 14 3Z'}/><Circle cx={8.5} cy={13} r={1.6}/><Circle cx={12} cy={8.3} r={1.6}/><Circle cx={17.5} cy={8.8} r={1.6}/>
    </Svg>
  );
}

export default Palette;
