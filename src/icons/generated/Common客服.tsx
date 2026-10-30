/**
 * 自动生成，请勿手动修改。
 * 来源：图标/通用图标/客服.svg
 */
import React from 'react';
import Svg, { Path, Rect } from 'react-native-svg';

export interface Common客服Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function Common客服({ size = 32, color = '#14171F', style }: Common客服Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      color={color}
      style={style}
    >
      
      <Path d={'M4 13v-1a8 8 0 0 1 16 0v1'}/><Path d={'M19.5 19c0 1.9-2.2 2.6-5 2.6'}/><Rect x={2.5} y={12.5} width={4.5} height={6.5} rx={1.8}/><Rect x={17} y={12.5} width={4.5} height={6.5} rx={1.8}/>
    </Svg>
  );
}

export default Common客服;
