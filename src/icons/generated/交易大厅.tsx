/**
 * 自动生成，请勿手动修改。
 * 来源：图标/功能图标/交易大厅.svg
 */
import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

export interface 交易大厅Props {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 交易大厅({ size = 32, color = '#14171F', style }: 交易大厅Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      color={color}
      style={style}
    >
      
      <Path d={'M3 12 16 4l13 8z'} fill={'currentColor'}/><Rect x={5} y={13.5} width={22} height={2} rx={1} fill={'currentColor'}/><Rect x={6.5} y={17} width={3.4} height={9} rx={1} fill={'currentColor'}/><Rect fill={'#F4511E'} x={14.3} y={17} width={3.4} height={9} rx={1}/><Rect x={22.1} y={17} width={3.4} height={9} rx={1} fill={'currentColor'}/><Rect x={3.5} y={27} width={25} height={2.4} rx={1.2} fill={'currentColor'}/><Circle fill={'#fff'} cx={16} cy={9.2} r={1.8}/>
    </Svg>
  );
}

export default 交易大厅;
