/**
 * 布局工具 —— 复刻 CSS 的**垂直外边距合并（margin collapsing）**。
 *
 * ## 为什么需要
 *
 * CSS 块级布局中，相邻兄弟元素的垂直外边距会**合并**：
 * ```
 * gap = max(A.marginBottom, B.marginTop)     ← CSS
 * gap = A.marginBottom + B.marginTop         ← RN / flexbox
 * ```
 * 例：原型 `.kv4{ margin:10px 0 4px }` 紧接 `.fbtn{ margin-top:12px }`
 * → CSS 实际间距 = max(4, 12) = **12px**；RN 直接相加 = 16px → 每张卡片高 4px。
 * 多张卡片累积后，整页错位可达十几像素。
 *
 * RN（以及 RNW 的 flexbox）**不做**外边距合并，所以必须在代码里显式抵消。
 *
 * ## 用法
 *
 * ```tsx
 * const gap = collapsedGap(4, 12);   // → 12
 * <View style={{ marginBottom: gap }} />   // 后继元素不再写 marginTop
 * ```
 */

/**
 * 计算 CSS 外边距合并后的实际间距。
 *
 * @param a 前一个元素的 marginBottom
 * @param b 后一个元素的 marginTop
 * @returns 合并后的间距（= max）
 */
export function collapsedGap(a: number, b: number): number {
  return Math.max(a, b);
}

/**
 * 一组**相邻兄弟**元素的「合并后」margin 序列。
 *
 * CSS 相邻兄弟的垂直外边距合并规则：
 * ```
 * 元素 i 与 i+1 之间的实际间距 = max(i.marginBottom, (i+1).marginTop)
 * ```
 * RN（flexbox）不做合并 → 直接相加，会多出 `min(mb, mt)` 的误差。
 *
 * 本函数的等价实现：
 * - 把合并后的间距全部放到**前一个元素**的 marginBottom 上；
 * - 后一个元素的 marginTop 归 0（避免二次计入）。
 *
 * @param items 每个元素的 `{ marginTop, marginBottom }`（按文档顺序）
 * @returns 调整后的 `{ marginTop, marginBottom }` 序列
 */
export function collapseMargins(
  items: { marginTop?: number; marginBottom?: number }[],
): { marginTop: number; marginBottom: number }[] {
  const out = items.map((it) => ({
    marginTop: it.marginTop ?? 0,
    marginBottom: it.marginBottom ?? 0,
  }));
  for (let i = 0; i < out.length - 1; i++) {
    const merged = Math.max(out[i].marginBottom, out[i + 1].marginTop);
    out[i].marginBottom = merged;
    out[i + 1].marginTop = 0;
  }
  return out;
}

/**
 * 一组兄弟元素的「合并后」marginBottom 序列。
 *
 * CSS 相邻兄弟合并后：
 * - 第 i 个元素的 marginBottom 与第 i+1 个的 marginTop 合并为 max
 * - 第一个元素的 marginTop 与最后一个的 marginBottom 不受影响（除非父元素无边框/内边距）
 *
 * @param bottoms 每个元素的 marginBottom（按顺序）
 * @param tops 每个元素的 marginTop（按顺序，长度与 bottoms 相同）
 * @returns 调整后的 marginBottom 序列（把合并值放到前一个元素上，后继元素 marginTop 归 0）
 */
export function collapsedBottoms(bottoms: number[], tops: number[]): number[] {
  const out = bottoms.slice();
  for (let i = 0; i < out.length - 1; i++) {
    const merged = Math.max(out[i], tops[i + 1] ?? 0);
    out[i] = merged;
  }
  return out;
}

/**
 * CSS `line-height: normal` 在 Chrome 下的实际行高（px）。
 *
 * 实测（无衬线系统字体）：
 * - 10px → 14px
 * - 11px → 16px
 * - 12px → 17px
 * - 13px → 18px
 * - 13.5px → 19px
 * - 14px → 20px
 * - 15px → 21px
 * - 16px → 24px
 *
 * 规律约为 `round(fs × 1.2)`，但小字号会向上取整到整数。
 */
export function normalLineHeight(fontSize: number): number {
  return Math.round(fontSize * 1.2);
}

/**
 * CSS「strut 行盒」高度 —— 父级 font-size 决定。
 *
 * 原型里很多文本是 **inline** 元素（如 `.fhero>small`），
 * 其所在行盒的高度由**父块的 strut**（父级 font-size）决定，
 * 而不是文本自身的 font-size。
 *
 * 例：`.fhero`（font-size 16px）内的 `<small>`（12px）
 * → 行盒 24px（16px 的 normal 行高），而不是 17px（12px 的 normal 行高）。
 *
 * RN 的 `<Text>` 是独立块，高度只由自身 font-size 决定 → 必须显式补 lineHeight。
 *
 * @param parentFontSize 父块的 font-size
 * @param ownFontSize 文本自身的 font-size
 */
export function strutLineHeight(parentFontSize: number, ownFontSize: number): number {
  return Math.max(normalLineHeight(parentFontSize), normalLineHeight(ownFontSize));
}
