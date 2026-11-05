/**
 * 自动生成，请勿手动修改。
 * 来源：图标/通用图标/mail.svg
 */
import React from 'react';
import Svg, { Path, Rect } from 'react-native-svg';

export interface MailProps {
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

export function Mail({
  size = 32,
  width,
  height,
  color = '#14171F',
  style,
}: MailProps) {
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
      
      <Rect x={2.5} y={5} width={23} height={18} rx={2.5}/><Path d={'m3 7 11 8 11-8'} strokeLinejoin={'round'}/>
    </Svg>
  );
}

export default Mail;
