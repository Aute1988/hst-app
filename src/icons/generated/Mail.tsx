/**
 * 自动生成，请勿手动修改。
 * 来源：图标/通用图标/mail.svg
 */
import React from 'react';
import Svg, { Path, Rect } from 'react-native-svg';

export interface MailProps {
  /** 图标尺寸（正方形） */
  size?: number;
  /** 图标主色，影响 currentColor 与继承色 */
  color?: string;
  style?: React.ComponentProps<typeof Svg>['style'];
}

export function Mail({ size = 32, color = '#14171F', style }: MailProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      color={color}
      style={style}
    >
      
      <Rect x={2.5} y={5} width={23} height={18} rx={2.5}/><Path d={'m3 7 11 8 11-8'} strokeLinejoin={'round'}/>
    </Svg>
  );
}

export default Mail;
