/**
 * 自动生成，请勿手动修改。
 * 来源：图标/通用图标/gear.svg
 */
import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

export interface GearProps {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function Gear({ size = 32, color = '#14171F', style }: GearProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 26 26"
      fill="none"
      color={color}
      style={style}
    >
      
      <Path d={'M13 2.5 22 7.7v10.6L13 23.5 4 18.3V7.7z'} strokeLinejoin={'round'}/><Circle cx={13} cy={13} r={3.2}/>
    </Svg>
  );
}

export default Gear;
