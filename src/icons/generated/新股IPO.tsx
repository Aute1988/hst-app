/**
 * 自动生成，请勿手动修改。
 * 来源：图标/功能图标/新股IPO.svg
 */
import React from 'react';
import Svg, { Path, Text } from 'react-native-svg';

export interface 新股IPOProps {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 新股IPO({ size = 32, color = '#14171F', style }: 新股IPOProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      color={color}
      style={style}
    >
      
      <Path d={'M3 9a2 2 0 0 1 2-2h22a2 2 0 0 1 2 2v3.5a3.5 3.5 0 0 0 0 7V23a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3.5a3.5 3.5 0 0 0 0-7z'} fill={'currentColor'}/><Text fill={'#fff'} x={16} y={19.2} textAnchor={'middle'} fontSize={8.2} fontWeight={'bold'}>IPO</Text>
    </Svg>
  );
}

export default 新股IPO;
