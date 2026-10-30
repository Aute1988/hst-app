/**
 * 自动生成，请勿手动修改。
 * 来源：图标/底部导航/市场_未选中.svg
 */
import React from 'react';
import Svg, { Path, Rect } from 'react-native-svg';

export interface 市场_未选中Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 市场_未选中({ size = 32, color = '#14171F', style }: 市场_未选中Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      color={color}
      style={style}
    >
      
      <Rect x={3} y={3} width={26} height={26} rx={4} fill={'#CFCFD4'}/><Path d={'M12 22v-6M16 22V11M20 22v-8'} stroke={'#fff'} strokeWidth={2.2} strokeLinecap={'round'}/>
    </Svg>
  );
}

export default 市场_未选中;
