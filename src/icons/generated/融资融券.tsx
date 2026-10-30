/**
 * 自动生成，请勿手动修改。
 * 来源：图标/功能图标/融资融券.svg
 */
import React from 'react';
import Svg, { Circle, Text } from 'react-native-svg';

export interface 融资融券Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 融资融券({ size = 32, color = '#14171F', style }: 融资融券Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      color={color}
      style={style}
    >
      
      <Text x={14.5} y={25.5} textAnchor={'middle'} fontSize={22} fontWeight={'bold'} fill={'currentColor'}>融</Text><Circle fill={'#0B7A4B'} stroke={'#fff'} strokeWidth={1.8} cx={26.5} cy={7} r={3.6}/>
    </Svg>
  );
}

export default 融资融券;
