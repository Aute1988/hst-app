/**
 * 自动生成，请勿手动修改。
 * 来源：图标/功能图标/活动.svg
 */
import React from 'react';
import Svg, { Path, Rect } from 'react-native-svg';

export interface 活动Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 活动({ size = 32, color = '#14171F', style }: 活动Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      color={color}
      style={style}
    >
      
      <Rect x={4} y={12} width={24} height={6} rx={1.6} fill={'currentColor'}/><Rect x={6} y={18} width={20} height={10} rx={1.6} fill={'currentColor'}/><Rect fill={'#F4511E'} x={14} y={12} width={4} height={16}/><Path fill={'none'} stroke={'#F4511E'} strokeWidth={2.4} strokeLinecap={'round'} strokeLinejoin={'round'} d={'M16 12c-2-6-9-6.5-7-1.2M16 12c2-6 9-6.5 7-1.2'}/>
    </Svg>
  );
}

export default 活动;
