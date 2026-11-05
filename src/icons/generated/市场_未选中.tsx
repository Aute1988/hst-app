/**
 * 自动生成，请勿手动修改。
 * 来源：图标/底部导航/市场_未选中.svg
 */
import React from 'react';
import Svg, { Path, Rect } from 'react-native-svg';

export interface 市场_未选中Props {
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

export function 市场_未选中({
  size = 32,
  width,
  height,
  color = '#14171F',
  style,
}: 市场_未选中Props) {
  const w = width ?? size;
  const h = height ?? size;
  return (
    <Svg
      width={w}
      height={h}
      viewBox="0 0 32 32"
      fill="none"
      color={color}
      style={style}
    >
      
      <Rect x={3} y={3} width={26} height={26} rx={4} fill={color}/><Path d={'M12 22v-6M16 22V11M20 22v-8'} stroke={'#fff'} strokeWidth={2.2} strokeLinecap={'round'}/>
    </Svg>
  );
}

export default 市场_未选中;
