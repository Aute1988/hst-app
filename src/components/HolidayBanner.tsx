/**
 * ⭐⭐ **2026-11-28** —— **休市日提示横幅**。
 *
 * ## 用途
 *
 * 周末 / 节假日 / 临时休市时，行情是**最后一个交易日**的收盘快照。
 * ⇒ 用横幅明确告诉用户：「今天休市，数据停在哪天」。
 *
 * ## 视觉
 *
 * 采用**暖色警示**配色（与页面主色的蓝紫区分开）：
 * 左侧竖条 + 圆形信息图标 + 主文案 + 副文案。
 *
 * ⚠️ 不用 `elevation`（安卓黑块）⇒ 用 `boxShadow`（见 `src/theme/shadows.ts`）。
 */

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useTheme } from '../theme/ThemeContext';
import { FONT_SIZE } from '../theme/tokens';
import type { MarketHolidayNotice } from '../utils/marketHoliday';

/**
 * 休市提示横幅。
 *
 * @param notice 提示数据（`null` ⇒ 不渲染）
 */
export function HolidayBanner({
  notice,
}: {
  notice: MarketHolidayNotice | null | undefined;
}) {
  const { colors } = useTheme();

  if (!notice) return null;

  /**
   * 节假日用**橙红**警示，周末用**琥珀黄**（稍温和）。
   */
  const accent = notice.kind === 'holiday' ? '#E8543A' : '#D99414';

  return (
    <View
      style={[
        s.wrap,
        {
          backgroundColor: colors.card,
          borderColor: accent,
        },
      ]}
      accessibilityRole="alert"
      accessibilityLabel={notice.text}
    >
      {/* 左侧竖条 */}
      <View style={[s.bar, { backgroundColor: accent }]} />

      {/* 信息图标（时钟 + 感叹号） */}
      <View style={s.iconWrap}>
        <Svg width={14} height={14} viewBox="0 0 24 24">
          <Circle
            cx={12}
            cy={12}
            r={9.2}
            stroke={accent}
            strokeWidth={2}
            fill="none"
          />
          <Path
            d="M12 7.2v5.2l3.4 2"
            stroke={accent}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </Svg>
      </View>

      {/* 文案 */}
      <View style={s.textWrap}>
        <Text style={[s.title, { color: colors.t1 }]} numberOfLines={1}>
          今日{notice.label}休市
        </Text>
        <Text style={[s.sub, { color: colors.t3 }]} numberOfLines={2}>
          {notice.detail}
        </Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    /**
     * ⚠️ 横向边距 **8px** —— 与原型 `.blk` 的手机宽度边距一致
     *    （`components.css` 的 `@media (max-width:480px)` 规则）。
     */
    marginHorizontal: 8,
    marginTop: 12,
    marginBottom: 0,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 9,
    paddingRight: 12,
    overflow: 'hidden',
  },
  bar: {
    width: 3,
    alignSelf: 'stretch',
    marginRight: 10,
  },
  iconWrap: {
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  textWrap: {
    flex: 1,
  },
  title: {
    fontSize: FONT_SIZE.body,
    fontWeight: '700',
    marginBottom: 2,
  },
  sub: {
    fontSize: FONT_SIZE.caption,
    lineHeight: FONT_SIZE.caption * 1.5,
  },
});
