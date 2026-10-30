/**
 * 自动生成，请勿手动修改。
 * 来源：图标/国旗/香港.svg
 */
import React from 'react';
import Svg, { Circle, G, Path } from 'react-native-svg';

export interface 香港Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 香港({ size = 32, color = '#14171F', style }: 香港Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      color={color}
      style={style}
    >
      
      <Circle cx={10} cy={10} r={10} fill={'#DE2910'}/><G fill={'#fff'}><Path transform={[{"translateX":10},{"translateY":10},{"rotate":"0deg"},{"translateX":-10},{"translateY":-10}]} d={'M10 10c-.6-2.2.2-4.6 2.2-5.6-.4 1.6.2 3.2-.6 4.4-.5.7-1 1-1.6 1.2z'}/><Path transform={[{"translateX":10},{"translateY":10},{"rotate":"72deg"},{"translateX":-10},{"translateY":-10}]} d={'M10 10c-.6-2.2.2-4.6 2.2-5.6-.4 1.6.2 3.2-.6 4.4-.5.7-1 1-1.6 1.2z'}/><Path transform={[{"translateX":10},{"translateY":10},{"rotate":"144deg"},{"translateX":-10},{"translateY":-10}]} d={'M10 10c-.6-2.2.2-4.6 2.2-5.6-.4 1.6.2 3.2-.6 4.4-.5.7-1 1-1.6 1.2z'}/><Path transform={[{"translateX":10},{"translateY":10},{"rotate":"216deg"},{"translateX":-10},{"translateY":-10}]} d={'M10 10c-.6-2.2.2-4.6 2.2-5.6-.4 1.6.2 3.2-.6 4.4-.5.7-1 1-1.6 1.2z'}/><Path transform={[{"translateX":10},{"translateY":10},{"rotate":"288deg"},{"translateX":-10},{"translateY":-10}]} d={'M10 10c-.6-2.2.2-4.6 2.2-5.6-.4 1.6.2 3.2-.6 4.4-.5.7-1 1-1.6 1.2z'}/></G>
    </Svg>
  );
}

export default 香港;
