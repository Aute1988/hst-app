/**
 * 自动生成，请勿手动修改。
 * 来源：图标/Logo/谷歌.svg
 */
import React from 'react';
import Svg, { Path } from 'react-native-svg';

export interface 谷歌Props {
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

export function 谷歌({
  size = 32,
  width,
  height,
  color = '#14171F',
  style,
}: 谷歌Props) {
  const w = width ?? size;
  const h = height ?? size;
  return (
    <Svg
      width={w}
      height={h}
      viewBox="0 0 48 48"
      fill="none"
      color={color}
      style={style}
    >
      
      <Path fill={'#4285F4'} d={'M45 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h11.8a10 10 0 0 1-4.4 6.6v5.5h7.1c4.2-3.8 6.5-9.5 6.5-16.1z'}/><Path fill={'#34A853'} d={'M24 46c5.9 0 10.9-2 14.5-5.4l-7.1-5.5c-2 1.3-4.5 2.1-7.4 2.1-5.7 0-10.6-3.9-12.3-9H4.4v5.7A22 22 0 0 0 24 46z'}/><Path fill={'#FBBC05'} d={'M11.7 28.2a13 13 0 0 1 0-8.4V14H4.4a22 22 0 0 0 0 20z'}/><Path fill={'#EA4335'} d={'M24 10.8c3.2 0 6.1 1.1 8.4 3.3l6.3-6.3A22 22 0 0 0 4.4 14l7.3 5.8c1.7-5.1 6.6-9 12.3-9z'}/>
    </Svg>
  );
}

export default 谷歌;
