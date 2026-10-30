/**
 * 自动生成，请勿手动修改。
 * 来源：图标/国旗/中国.svg
 */
import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

export interface 中国Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 中国({ size = 32, color = '#14171F', style }: 中国Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      color={color}
      style={style}
    >
      
      <Circle cx={10} cy={10} r={10} fill={'#DE2910'}/><Circle cx={11.5} cy={4.5} r={'.8'} fill={'#FFDE00'}/><Circle cx={13.3} cy={6.6} r={'.8'} fill={'#FFDE00'}/><Circle cx={13.3} cy={9.4} r={'.8'} fill={'#FFDE00'}/><Circle cx={11.5} cy={11.5} r={'.8'} fill={'#FFDE00'}/><Path d={'m6 4.6.9 2.7h2.8L7.4 8.9l.9 2.7L6 9.9l-2.3 1.7.9-2.7-2.3-1.6h2.8z'} fill={'#FFDE00'}/>
    </Svg>
  );
}

export default 中国;
