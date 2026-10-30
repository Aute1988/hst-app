/**
 * 自动生成，请勿手动修改。
 * 来源：图标/国旗/美国.svg
 */
import React from 'react';
import Svg, { Circle, ClipPath, G, Rect } from 'react-native-svg';

export interface 美国Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 美国({ size = 32, color = '#14171F', style }: 美国Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      color={color}
      style={style}
    >
      <ClipPath id="usf"><Circle cx={10} cy={10} r={10}/></ClipPath>
      <G clipPath={'url(#usf)'}><Rect width={20} height={20} fill={'#fff'}/><Rect y={0.00} width={20} height={1.54} fill={'#B22234'}/><Rect y={3.08} width={20} height={1.54} fill={'#B22234'}/><Rect y={6.16} width={20} height={1.54} fill={'#B22234'}/><Rect y={9.24} width={20} height={1.54} fill={'#B22234'}/><Rect y={12.32} width={20} height={1.54} fill={'#B22234'}/><Rect y={15.40} width={20} height={1.54} fill={'#B22234'}/><Rect width={10} height={10.8} fill={'#3C3B6E'}/><G fill={'#fff'}><Circle cx={2.5} cy={2.5} r={'.6'}/><Circle cx={5} cy={2.5} r={'.6'}/><Circle cx={7.5} cy={2.5} r={'.6'}/><Circle cx={3.7} cy={4.8} r={'.6'}/><Circle cx={6.2} cy={4.8} r={'.6'}/><Circle cx={2.5} cy={7.1} r={'.6'}/><Circle cx={5} cy={7.1} r={'.6'}/><Circle cx={7.5} cy={7.1} r={'.6'}/></G></G>
    </Svg>
  );
}

export default 美国;
