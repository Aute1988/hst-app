/**
 * 自动生成，请勿手动修改。
 * 来源：图标/功能图标/榜单.svg
 */
import React from 'react';
import Svg, { Rect, Text } from 'react-native-svg';

export interface 榜单Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 榜单({ size = 32, color = '#14171F', style }: 榜单Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      color={color}
      style={style}
    >
      
      <Rect fill={'#F4511E'} x={11} y={8} width={10} height={20} rx={1.6}/><Rect x={2.5} y={15} width={8.5} height={13} rx={1.6} fill={'currentColor'}/><Rect x={21} y={19} width={8.5} height={9} rx={1.6} fill={'currentColor'}/><Text fill={'#fff'} x={16} y={18.5} textAnchor={'middle'} fontSize={8} fontWeight={'bold'}>1</Text>
    </Svg>
  );
}

export default 榜单;
