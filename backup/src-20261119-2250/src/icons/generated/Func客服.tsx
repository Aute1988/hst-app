/**
 * 自动生成，请勿手动修改。
 * 来源：图标/功能图标/客服.svg
 */
import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useIconSemantics } from '../IconContext';

export interface Func客服Props {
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

export function Func客服({
  size = 32,
  width,
  height,
  color: colorProp = undefined,
  icR: icRProp,
  icG: icGProp,
  icW: icWProp,
  style,
}: Func客服Props) {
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
      
      <Path fill={'none'} stroke={color} strokeWidth={3} strokeLinecap={'round'} strokeLinejoin={'round'} d={'M6 18v-3a10 10 0 0 1 20 0v3'}/><Rect x={3} y={16} width={7} height={10} rx={3} fill={color}/><Rect x={22} y={16} width={7} height={10} rx={3} fill={color}/><Path fill={'none'} stroke={icG} strokeWidth={2.2} strokeLinecap={'round'} strokeLinejoin={'round'} d={'M25.5 26c0 2.4-2.8 3.4-6.5 3.4'}/><Circle fill={icG} cx={17.5} cy={29.4} r={2}/>
    </Svg>
  );
}

export default Func客服;
