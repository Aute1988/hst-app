/**
 * 自动生成，请勿手动修改。
 * 来源：图标/通用图标/search.svg
 */
import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

export interface SearchProps {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function Search({ size = 32, color = '#14171F', style }: SearchProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      color={color}
      style={style}
    >
      
      <Circle cx={12.5} cy={12.5} r={9}/><Path d={'m19.5 19.5 5 5'} strokeLinecap={'round'}/>
    </Svg>
  );
}

export default Search;
