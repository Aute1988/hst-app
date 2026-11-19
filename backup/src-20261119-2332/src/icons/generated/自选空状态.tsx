/**
 * 自动生成，请勿手动修改。
 * 来源：图标/插画/自选空状态.svg
 */
import React from 'react';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

export interface 自选空状态Props {
  /** 图标尺寸（正方形图标使用） */
  size?: number;
  /** 宽度（非正方形图标使用，优先级高于 size） */
  width?: number;
  /** 高度（非正方形图标使用，优先级高于 size） */
  height?: number;
  /**
   * 图标主色（currentColor 语义）。
   * 对应原型 `.ic2{color:var(--icink)}` —— 暗夜主题应为 #E8EDF5。
   * 留空则自动取主题令牌（--icink）。
   */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 自选空状态({
  size = 32,
  width,
  height,
  color = '#14171F',
  style,
}: 自选空状态Props) {
  const w = width ?? size;
  const h = height ?? size;
  return (
    <Svg
      width={w}
      height={h}
      viewBox="0 0 160 160"
      fill="none"
      color={color}
      style={style}
    >
      
      <Circle cx={80} cy={84} r={62} fill={'#E4E8F2'}/><Rect x={40} y={18} width={80} height={22} rx={3} fill={'#A9C1EA'}/><Rect x={47} y={40} width={66} height={104} rx={4} fill={'#fff'}/><G stroke={'#8DB0E6'} strokeWidth={2}><Path d={'M54 52v14M54 76v14M54 100v14M78 22v14M84 20v14'}/></G><G fill={'#8DB0E6'}><Rect x={52} y={55} width={4} height={7}/><Rect x={52} y={79} width={4} height={7}/><Rect x={52} y={103} width={4} height={7}/><Rect x={76} y={25} width={4} height={7} fill={'#fff'}/><Rect x={82} y={23} width={4} height={7} fill={'#fff'}/></G><G fill={'#E9ECF2'}><Rect x={64} y={58} width={40} height={4} rx={2}/><Rect x={64} y={82} width={40} height={4} rx={2}/><Rect x={64} y={106} width={40} height={4} rx={2}/></G><Path d={'M98 64v-8a2 2 0 0 1 4 0v6l5 1c2 .5 2.5 2 2 4l-1.5 6h-8l-4-5c-1-1.5 1-3 2.5-1.5z'} fill={'#fff'} stroke={'#F5A623'} strokeWidth={1.6}/>
    </Svg>
  );
}

export default 自选空状态;
