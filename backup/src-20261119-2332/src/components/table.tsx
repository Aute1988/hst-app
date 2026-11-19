/**
 * 数据表格（`.tbl`）—— 精确复刻原型 CSS Grid 表格。
 *
 * 原型（`index.html` L692-695）：
 * ```css
 * .tbl .tr{ display:grid; grid-template-columns:var(--cols); align-items:center;
 *           gap:6px; padding:10px 14px; font-size:12.5px;
 *           border-top:1px solid rgba(120,135,165,.1); cursor:pointer }
 * .tbl .tr:first-child{ border-top:0 }
 * .tbl .tr>span{ min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
 * .tbl .tr>span:not(:first-child){ text-align:right }
 * .tbl .th{ font-size:11px; color:#98A1B2; padding:9px 14px; cursor:default }
 * .tbl small{ display:block; font-size:10.5px; color:#98A1B2; margin-top:2px;
 *             overflow:hidden; text-overflow:ellipsis }
 * ```
 *
 * ⚠️ **CSS Grid `fr` 与 RN Flexbox（Yoga）的等价性**：
 *   - CSS Grid：`colWidth = (contentWidth - gap*(n-1)) * fr / Σfr`
 *   - Yoga：`flexBasis:0` + `flexGrow:fr`，`gap` 单独扣除 → 结果一致。
 *
 * ⚠️ **右对齐语义**（最容易踩坑的一点）：
 *   原型 `.tbl .tr>span:not(:first-child){ text-align:right }` 作用在
 *   **grid item 本身**上 —— span 宽度 = 列宽（grid item 默认 stretch），
 *   文字在**列宽内**右对齐。
 *   RN 若用 `alignItems:'flex-end'`（span 收缩到内容宽再靠右），
 *   x 坐标会与原型相差「列宽 - 文字宽」。
 *   → 正确做法：cell 占满列宽（`flex:1`），内部文字用 `textAlign:'right'`。
 *
 * ⚠️ **左对齐不要显式写 `textAlign:'left'`**：
 *   Chrome 的 computed 值会把 `start` 与 `left` 视为不同字符串 ——
 *   原型未声明 `text-align` → computed = `start`；
 *   RN 若写 `textAlign:'left'` → computed = `left` → 被判为样式差异。
 *   故左对齐一律**不写** `textAlign`。
 */
import React, { createContext, useContext } from 'react';
import { View, Text, StyleSheet, type ViewStyle, type TextStyle } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { ScalePressable } from './press';

/** 列定义 */
export interface TblCol {
  /** CSS Grid 的 `fr` 值 */
  flex: number;
  /** 表头文案（数据行忽略） */
  title?: string;
}

/** 当前列的对齐方式 */
const AlignCtx = createContext<'left' | 'right'>('left');

/**
 * 表格单元格 —— 对应原型的 `<span>`（grid item）。
 *
 * cell 本身占满列宽；内部文字按列对齐方式靠左 / 靠右。
 *
 * @param flex 该列的 `fr` 值（CSS Grid 的列宽比例）
 */
export function TblCell({
  children,
  style,
  align,
  flex,
}: {
  children: React.ReactNode;
  style?: ViewStyle;
  /** 覆盖上下文中的对齐方式 */
  align?: 'left' | 'right';
  /** 列宽比例（`.tbl` 的 `--cols`） */
  flex?: number;
}) {
  const ctx = useContext(AlignCtx);
  const a = align ?? ctx;
  return (
    <View style={[st.cell, flex != null && { flex }, style]}>
      <AlignCtx.Provider value={a}>{children}</AlignCtx.Provider>
    </View>
  );
}

/**
 * 按当前列对齐方式设置 `textAlign`。
 *
 * ⚠️ 左对齐时返回 `undefined` —— 让浏览器沿用默认值 `start`
 *    （与原型「未声明 text-align」一致）。
 */
function useCellAlign(): TextStyle['textAlign'] {
  const a = useContext(AlignCtx);
  return a === 'right' ? 'right' : undefined;
}

/** 表头行（`.tbl .th`） */
export function TblHead({ cols }: { cols: TblCol[] }) {
  const { fontScale } = useTheme();
  return (
    /** ⚠️ `.tbl .th{ padding:9px 14px }` 覆盖了 `.tbl .tr{ padding:10px 14px }` —— 垂直内边距是 **9px** */
    <View style={[st.row, st.rowHead]}>
      {cols.map((c, i) => (
        <TblCell key={i} align={i === 0 ? 'left' : 'right'} flex={c.flex}>
          <ThText fontSize={11 * fontScale}>{c.title}</ThText>
        </TblCell>
      ))}
    </View>
  );
}

/** 表头文字（`.tbl .th`） */
function ThText({ children, fontSize }: { children?: React.ReactNode; fontSize: number }) {
  const align = useCellAlign();
  return (
    <Text style={[st.thText, { fontSize, textAlign: align }]}>{children}</Text>
  );
}

/**
 * 数据行（`.tbl .tr`）
 *
 * @param cols 列定义（决定 flex 比例）
 * @param onPress 点击回调（原型 `tbl()` 的 `r.on`）
 */
export function TblRow({
  cols,
  children,
  onPress,
}: {
  cols: TblCol[];
  children: React.ReactNode;
  onPress?: () => void;
}) {
  const { colors } = useTheme();
  const items = React.Children.toArray(children);
  const rowStyle = [st.row, st.rowBody, { borderTopColor: colors.rowLine }];

  const cells = cols.map((c, i) => (
    <TblCell key={i} align={i === 0 ? 'left' : 'right'} flex={c.flex}>
      {items[i] ?? null}
    </TblCell>
  ));

  if (!onPress) return <View style={rowStyle}>{cells}</View>;
  return (
    <ScalePressable onPress={onPress} scale={0.99} translateY={1} duration={110} style={rowStyle}>
      {cells}
    </ScalePressable>
  );
}

/**
 * 表格单元格内的次级文本（`.tbl small`）
 * `display:block; font-size:10.5px; color:#98A1B2; margin-top:2px`
 *
 * ⚠️ **颜色恒为 `#98A1B2`**：
 *   CSS 特异度 `.tbl small`（0,1,1）> `.u` / `.d`（0,1,0）
 *   → 原型里 `<small class="u">` 的涨跌色**不生效**，仍是灰色。
 *   （只有 `<small>` **内部**的 `<b class="u">` 才带涨跌色。）
 *
 * ⚠️ **对齐继承**：`.tbl small` 是块级子元素，`text-align` 从父级 `span` 继承
 *   → 非首列的小字也是**右对齐**。
 */
export function TblSub({ children }: { children: React.ReactNode }) {
  const { fontScale } = useTheme();
  const align = useCellAlign();
  return (
    <Text
      style={[
        st.subText,
        { fontSize: 10.5 * fontScale, color: '#98A1B2', textAlign: align },
      ]}
    >
      {children}
    </Text>
  );
}

/** 表格主文本（12.5px，`--t1`） */
export function TblText({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: TextStyle;
}) {
  const { colors, fontScale } = useTheme();
  const align = useCellAlign();
  return (
    <Text
      style={[
        st.cellText,
        { color: colors.t1, fontSize: 12.5 * fontScale, textAlign: align },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

/**
 * 表格数值文本 —— 对应原型的 `<b class="num">`。
 *
 * `.num` = `letter-spacing:.2px; font-variant-numeric:tabular-nums`
 */
export function TblNum({
  children,
  color,
  weight = '700',
  style,
}: {
  children: React.ReactNode;
  color?: string;
  weight?: TextStyle['fontWeight'];
  style?: TextStyle;
}) {
  const { colors, fontScale } = useTheme();
  const align = useCellAlign();
  return (
    <Text
      style={[
        st.cellText,
        {
          color: color ?? colors.t1,
          fontSize: 12.5 * fontScale,
          fontWeight: weight,
          fontVariant: ['tabular-nums'],
          letterSpacing: 0.2,
          textAlign: align,
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

/**
 * 表格加粗文本 —— 对应原型的 `<b>`（**不带** `.num`）。
 *
 * ⚠️ 原型里只有 `<b class="num">` 才带 `.num`
 *    （`letter-spacing:.2px; font-variant-numeric:tabular-nums`）；
 *    纯 `<b class="u">`（如涨跌率）**没有** `.num` →
 *    既无 letter-spacing，也无 tabular-nums。
 */
export function TblBold({
  children,
  color,
  style,
}: {
  children: React.ReactNode;
  color?: string;
  style?: TextStyle;
}) {
  const { colors, fontScale } = useTheme();
  const align = useCellAlign();
  return (
    <Text
      style={[
        st.cellText,
        { color: color ?? colors.t1, fontSize: 12.5 * fontScale, fontWeight: '700', textAlign: align },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

const st = StyleSheet.create({
  /** `.tbl .tr{ display:grid; align-items:center; gap:6px; padding:10px 14px }` */
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
  },
  /** 数据行：上边框 1px + 上下 padding 10px */
  rowBody: {
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  /** `.tbl .th{ padding:9px 14px }` —— 表头垂直内边距 9px（数据行是 10px） */
  rowHead: { paddingVertical: 9 },
  /** ⚠️ 不设 `flex` —— 每一列的宽度由 `TblCell` 的 `flex` prop（对应 CSS Grid 的 `fr`）决定 */
  cell: { minWidth: 0, justifyContent: 'center' },
  /** `.tbl .th{ font-size:11px; color:#98A1B2 }` */
  thText: { color: '#98A1B2', fontWeight: '400' },
  /** `.tbl .tr{ font-size:12.5px }` */
  cellText: { fontWeight: '400' },
  /** `.tbl small{ display:block; font-size:10.5px; color:#98A1B2; margin-top:2px }` */
  subText: { color: '#98A1B2', marginTop: 2, fontWeight: '400' },});
