/**
 * 自动生成，请勿手动修改。
 * 来源：图标/底部导航/我的_未选中.svg
 */
import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

export interface 我的_未选中Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 我的_未选中({ size = 32, color = '#14171F', style }: 我的_未选中Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      color={color}
      style={style}
    >
      
      <Circle cx={16} cy={11} r={7} fill={'#CFCFD4'}/><Path d={'M3.5 29c0-6.5 5.6-10 12.5-10s12.5 3.5 12.5 10z'} fill={'#CFCFD4'}/><Path d={'m16 21 1.6 2-1.6 5-1.6-5z'} fill={'#fff'}/>
    </Svg>
  );
}

export default 我的_未选中;
