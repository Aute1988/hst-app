/**
 * 自动生成，请勿手动修改。
 * 来源：图标/功能图标/港股ADR.svg
 */
import React from 'react';
import Svg, { Circle, Path, Text } from 'react-native-svg';

export interface 港股ADRProps {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 港股ADR({ size = 32, color = '#14171F', style }: 港股ADRProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      color={color}
      style={style}
    >
      
      <Path d={'M4 8a3 3 0 0 1 3-3h13l8 11-8 11H7a3 3 0 0 1-3-3z'} fill={'currentColor'}/><Text fill={'#fff'} x={13.2} y={19} textAnchor={'middle'} fontSize={7.2} fontWeight={'bold'}>ADR</Text><Circle fill={'#F4511E'} cx={23.2} cy={16} r={2}/>
    </Svg>
  );
}

export default 港股ADR;
