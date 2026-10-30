/**
 * 自动生成，请勿手动修改。
 * 来源：图标/通用图标/trend.svg
 */
import React from 'react';
import Svg, { Path } from 'react-native-svg';

export interface TrendProps {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function Trend({ size = 32, color = '#14171F', style }: TrendProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 26 26"
      fill="none"
      color={color}
      style={style}
    >
      
      <Path d={'M3 18 9 11l5 4 9-9'}/><Path d={'M3 23h20'}/>
    </Svg>
  );
}

export default Trend;
