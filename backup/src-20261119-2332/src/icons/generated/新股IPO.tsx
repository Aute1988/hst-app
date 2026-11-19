/**
 * 自动生成，请勿手动修改。
 * 来源：图标/功能图标/新股IPO.svg
 */
import React from 'react';
import Svg, { Path, Text } from 'react-native-svg';
import { useIconSemantics } from '../IconContext';

export interface 新股IPOProps {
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
  /** 语义红 —— 原型 var(--icr)：#F4511E / 鎏金 #E2502A（默认取主题值） */
  icR?: string;
  /** 语义绿 —— 原型 var(--icg)：#0B7A4B（默认取主题值） */
  icG?: string;
  /** 语义白 —— 原型 var(--icw)：#FFFFFF / 暗夜 #0F1729（默认取主题值） */
  icW?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function 新股IPO({
  size = 32,
  width,
  height,
  color: colorProp = undefined,
  icR: icRProp,
  icG: icGProp,
  icW: icWProp,
  style,
}: 新股IPOProps) {
  const w = width ?? size;
  const h = height ?? size;
  /**
   * 语义色默认取主题令牌（--icr / --icg / --icw），
   * 保证暗夜 / 鎏金主题下图标配色与原型完全一致。
   */
  const sem = useIconSemantics();
  const icR = icRProp ?? sem.icR;
  const icG = icGProp ?? sem.icG;
  const icW = icWProp ?? sem.icW;
  /**
   * `currentColor`（--icink）默认取主题令牌 ——
   * 暗夜主题应为 #E8EDF5，若写死 #14171F 会变成「黑图标黑底」。
   */
  const color = colorProp ?? sem.icInk;
  return (
    <Svg
      width={w}
      height={h}
      viewBox="0 0 32 32"
      fill="none"
      color={color}
      style={style}
    >
      
      <Path d={'M3 9a2 2 0 0 1 2-2h22a2 2 0 0 1 2 2v3.5a3.5 3.5 0 0 0 0 7V23a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3.5a3.5 3.5 0 0 0 0-7z'} fill={color}/><Text fill={icW} x={16} y={19.2} textAnchor={'middle'} fontSize={8.2} fontWeight={'800'}>IPO</Text>
    </Svg>
  );
}

export default 新股IPO;
