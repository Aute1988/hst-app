/**
 * 自动生成，请勿手动修改。
 * 来源：图标/通用图标/phone.svg
 */
import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

export interface PhoneProps {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function Phone({ size = 32, color = '#14171F', style }: PhoneProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 26 26"
      fill="none"
      color={color}
      style={style}
    >
      
      <Rect x={5} y={4} width={13} height={19} rx={2}/><Circle cx={11.5} cy={19} r={'.8'} fill={'#7B86A5'}/><Path d={'M21 3v6m0 0-2-2m2 2 2-2'} strokeLinecap={'round'}/>
    </Svg>
  );
}

export default Phone;
