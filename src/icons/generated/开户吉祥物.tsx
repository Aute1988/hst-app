/**
 * 自动生成，请勿手动修改。
 * 来源：图标/插画/开户吉祥物.svg
 */
import React from 'react';
import Svg, { Circle, Ellipse, G, Path, RadialGradient, Rect, Stop, TSpan, Text } from 'react-native-svg';

export interface 开户吉祥物Props {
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

export function 开户吉祥物({
  size = 32,
  width,
  height,
  color = '#14171F',
  style,
}: 开户吉祥物Props) {
  const w = width ?? size;
  const h = height ?? size;
  return (
    <Svg
      width={w}
      height={h}
      viewBox="0 0 330 240"
      fill="none"
      color={color}
      style={style}
    >
      <RadialGradient id="rb" cx=".4" cy=".35"><Stop key="rb-0" offset="0" stopColor="#FF6B6B" /><Stop key="rb-1" offset="1" stopColor="#E3262E" /></RadialGradient>
      <Path d={'M36 60l22-30 6 24z'} fill={'#FFC43D'}/><Path d={'M52 70 L90 40'} stroke={'#FFC43D'} strokeWidth={14} strokeLinecap={'round'}/><Path d={'M80 32l18 6-12 14z'} fill={'#FFC43D'}/><Rect x={50} y={150} width={76} height={76} rx={10} fill={'#E3262E'}/><Rect x={50} y={150} width={76} height={76} rx={10} fill={'url(#rb)'}/><Path d={'M68 205c16-6 26-22 32-40M80 210c14-4 24-14 30-30'} stroke={'#fff'} strokeWidth={7} fill={'none'} strokeLinecap={'round'}/><G transform={[{"translateX":234},{"translateY":96},{"rotate":"6deg"}]}><Rect width={78} height={104} rx={4} fill={'#E7F5F2'} stroke={'#3FAE9C'} strokeWidth={2}/><Text x={40} y={26} fill={'#3FAE9C'} fontSize={13} fontWeight={'bold'}>SFC</Text><Text x={12} y={56} fill={'#333'} fontSize={15}>牌</Text><Text x={12} y={80} fill={'#333'} fontSize={15}>照</Text><Text x={36} y={56} fill={'#E88A00'} fontSize={15}>12</Text><Text x={36} y={80} fill={'#E88A00'} fontSize={15}>459</Text></G><Rect x={226} y={182} width={96} height={40} rx={5} fill={'#FFB43B'}/><Text x={274} y={207} textAnchor={'middle'} fill={'#fff'} fontSize={11}><TSpan key={0} fontWeight={'bold'}>AUL711</TSpan></Text><Path d={'M170 228c-30 0-44-20-40-60 3-30 20-46 40-46s37 16 40 46c4 40-10 60-40 60z'} fill={'url(#rb)'}/><Ellipse cx={170} cy={182} rx={24} ry={38} fill={'#fff'}/><Path d={'M120 70c0-38 24-58 52-58s54 20 54 56c0 28-24 50-54 50s-52-20-52-48z'} fill={'url(#rb)'}/><Path d={'M138 26l-8-18 18 10zM200 26l10-18-2 22z'} fill={'#FFC43D'}/><Ellipse cx={152} cy={62} rx={14} ry={15} fill={'#fff'}/><Ellipse cx={196} cy={62} rx={14} ry={15} fill={'#fff'}/><Circle cx={156} cy={64} r={6} fill={'#222'}/><Circle cx={192} cy={64} r={6} fill={'#222'}/><Path d={'M138 46l26 8M210 46l-26 8'} stroke={'#222'} strokeWidth={4} strokeLinecap={'round'}/><Path d={'M142 90c18 14 46 14 62 0-6 22-56 22-62 0z'} fill={'#fff'}/><Path d={'M150 92l4 8 4-6M190 92l-4 8-4-6'} fill={'#fff'} stroke={'#E3262E'} strokeWidth={1.5}/><Rect x={206} y={128} width={26} height={42} rx={4} fill={'#fff'} stroke={'#ddd'} transform={[{"translateX":219},{"translateY":149},{"rotate":"14deg"},{"translateX":-219},{"translateY":-149}]}/><Circle cx={219} cy={140} r={4} fill={'#E3262E'} transform={[{"translateX":219},{"translateY":149},{"rotate":"14deg"},{"translateX":-219},{"translateY":-149}]}/><Ellipse cx={210} cy={164} rx={12} ry={10} fill={'#E3262E'}/><Ellipse cx={128} cy={176} rx={12} ry={10} fill={'#E3262E'}/>
    </Svg>
  );
}

export default 开户吉祥物;
