/**
 * 自动生成，请勿手动修改。
 * 来源：图标/功能图标/OTC.svg
 */
import React from 'react';
import Svg, { Circle, Rect, Text } from 'react-native-svg';

export interface OTCProps {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function OTC({ size = 32, color = '#14171F', style }: OTCProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      color={color}
      style={style}
    >
      
      <Rect x={3} y={8} width={24} height={17} rx={4} fill={'currentColor'}/><Text fill={'#fff'} x={15} y={19.8} textAnchor={'middle'} fontSize={8} fontWeight={'bold'}>OTC</Text><Circle fill={'#0B7A4B'} stroke={'#fff'} strokeWidth={1.8} cx={26.5} cy={8} r={3.6}/>
    </Svg>
  );
}

export default OTC;
