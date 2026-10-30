/**
 * 自动生成，请勿手动修改。
 * 来源：图标/通用图标/显示密码.svg
 */
import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

export interface 显示密码Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 显示密码({ size = 32, color = '#14171F', style }: 显示密码Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      color={color}
      style={style}
    >
      
      <Path d={'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z'}/><Circle cx={12} cy={12} r={3}/>
    </Svg>
  );
}

export default 显示密码;
