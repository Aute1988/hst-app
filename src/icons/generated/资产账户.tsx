/**
 * 自动生成，请勿手动修改。
 * 来源：图标/功能图标/资产账户.svg
 */
import React from 'react';
import Svg, { Path, Rect } from 'react-native-svg';

export interface 资产账户Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 资产账户({ size = 32, color = '#14171F', style }: 资产账户Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      color={color}
      style={style}
    >
      
      <Rect x={3} y={7} width={22} height={16} rx={3} fill={'currentColor'}/><Rect fill={'#fff'} x={3} y={11} width={22} height={3}/><Path fill={'#F4511E'} stroke={'#fff'} strokeWidth={1.8} d={'M24 15.5l6 2.2v4.1c0 3.6-2.6 6.2-6 7.2-3.4-1-6-3.6-6-7.2v-4.1z'}/><Path fill={'none'} stroke={'#fff'} strokeWidth={2} strokeLinecap={'round'} strokeLinejoin={'round'} d={'m21.4 22 1.8 1.8 3.3-3.4'}/>
    </Svg>
  );
}

export default 资产账户;
