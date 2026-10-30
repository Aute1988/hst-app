/**
 * 自动生成，请勿手动修改。
 * 来源：图标/底部导航/开户_未选中.svg
 */
import React from 'react';
import Svg, { Path, Rect } from 'react-native-svg';

export interface 开户_未选中Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 开户_未选中({ size = 32, color = '#14171F', style }: 开户_未选中Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      color={color}
      style={style}
    >
      
      <Rect x={4} y={13} width={24} height={16} rx={2} fill={'#FF5A7A'}/><Rect x={2.5} y={9} width={27} height={6} rx={1.5} fill={'#FF7A95'}/><Rect x={13.5} y={9} width={5} height={20} fill={'#FFC23D'}/><Path d={'M16 9c-2-5-8-6-7-2 .4 1.5 3 2 7 2zm0 0c2-5 8-6 7-2-.4 1.5-3 2-7 2z'} fill={'#FFB02E'}/>
    </Svg>
  );
}

export default 开户_未选中;
