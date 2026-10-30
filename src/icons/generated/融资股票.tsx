/**
 * 自动生成，请勿手动修改。
 * 来源：图标/功能图标/融资股票.svg
 */
import React from 'react';
import Svg, { Path } from 'react-native-svg';

export interface 融资股票Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 融资股票({ size = 32, color = '#14171F', style }: 融资股票Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      color={color}
      style={style}
    >
      
      <Path d={'M6 6h20v6a3 3 0 0 0 0 6v8H6v-8a3 3 0 0 0 0-6z'}/><Path d={'M12 12l3 2-3 2M20 12l-3 2 3 2'} stroke={'#F5A623'}/>
    </Svg>
  );
}

export default 融资股票;
