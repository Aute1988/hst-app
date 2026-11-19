/**
 * 自动生成，请勿手动修改。
 * 来源：图标/功能图标/大宗交易.svg
 */
import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useIconSemantics } from '../IconContext';

export interface 大宗交易Props {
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

export function 大宗交易({
  size = 32,
  width,
  height,
  color: colorProp = undefined,
  icR: icRProp,
  icG: icGProp,
  icW: icWProp,
  style,
}: 大宗交易Props) {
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
      
      <Circle fill={'none'} stroke={color} strokeWidth={3.4} strokeLinecap={'round'} strokeLinejoin={'round'} cx={14} cy={14.5} r={9}/><Circle cx={14} cy={14.5} r={3} fill={color}/><Rect fill={icG} stroke={icW} strokeWidth={1.8} x={19.5} y={17} width={9.5} height={12.5} rx={2.4}/><Path fill={'none'} stroke={icW} strokeWidth={2} strokeLinecap={'round'} strokeLinejoin={'round'} d={'M24.2 19.8v6.6M21.8 24l2.4 2.4 2.4-2.4'}/>
    </Svg>
  );
}

export default 大宗交易;
