/**
 * 自动生成，请勿手动修改。
 * 来源：图标/通用图标/隐藏密码.svg
 */
import React from 'react';
import Svg, { Path } from 'react-native-svg';

export interface 隐藏密码Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 隐藏密码({ size = 32, color = '#14171F', style }: 隐藏密码Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      color={color}
      style={style}
    >
      
      <Path d={'M10.6 5.1A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.2M6.6 6.6C3.7 8.4 2 12 2 12s3.6 7 10 7c1.9 0 3.6-.6 5-1.5'}/><Path d={'M9.9 9.9a3 3 0 0 0 4.2 4.2'}/><Path d={'M3 3l18 18'}/>
    </Svg>
  );
}

export default 隐藏密码;
