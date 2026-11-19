/**
 * 自动生成，请勿手动修改。
 * 来源：图标/通用图标/search.svg
 */
import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

export interface SearchProps {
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

export function Search({
  size = 32,
  width,
  height,
  color = '#14171F',
  style,
}: SearchProps) {
  const w = width ?? size;
  const h = height ?? size;
  return (
    <Svg
      width={w}
      height={h}
      viewBox="0 0 28 28"
      fill="none"
      stroke={color}
      strokeWidth="2.2"
      color={color}
      style={style}
    >
      
      <Circle cx={12.5} cy={12.5} r={9}/><Path d={'m19.5 19.5 5 5'} strokeLinecap={'round'}/>
    </Svg>
  );
}

export default Search;
