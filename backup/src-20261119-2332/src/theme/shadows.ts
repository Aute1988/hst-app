/**
 * 阴影工具 —— 1:1 复刻原型 CSS `box-shadow`。
 *
 * ## 为什么要这个文件
 *
 * 原型的卡片/浮层用**多层** CSS 阴影表达立体感，例如：
 * ```css
 * --sh1: 0 1px 2px rgba(16,32,72,.06), 0 4px 12px rgba(16,32,72,.06);
 * --hl : inset 0 1px 0 rgba(255,255,255,.9);
 * .fcard { box-shadow: var(--sh1), var(--hl); }
 * ```
 * 而 React Native 的 `shadowColor / shadowOffset / shadowRadius / shadowOpacity`
 * **只能表达单层阴影**，无法表达 inset（内阴影）。
 *
 * React Native Web 从 v0.18 起支持 `boxShadow` 样式属性，支持两种写法：
 * - 字符串：`'0 1px 2px rgba(0,0,0,.06), inset 0 1px 0 rgba(255,255,255,.9)'`
 * - 数组：`[{ offsetX, offsetY, blurRadius, spreadDistance, color, inset }]`
 *
 * 本文件把原型的 `--sh1 / --sh2 / --hl` 精确转成 `boxShadow` 字符串，
 * 从而在 **Web** 上与原型像素级一致；在原生端（iOS/Android）会退化为
 * RN 原生不支持的样式 → 由 `shadowColor` 系列兜底。
 *
 * ⚠️ 用法：`style={{ ...st.card, boxShadow: shadowCss(colors) }}`
 */

/** 单层阴影参数 */
export interface ShadowLayer {
  /** X 偏移（px） */
  x: number;
  /** Y 偏移（px） */
  y: number;
  /** 模糊半径（px） */
  blur: number;
  /** 阴影颜色（任意 CSS 颜色） */
  color: string;
  /** 是否内阴影 */
  inset?: boolean;
  /** 扩展半径（px） */
  spread?: number;
}

/**
 * 把阴影层数组转成 CSS `box-shadow` 字符串。
 *
 * 顺序与 CSS 一致（第一层在最上）。
 */
export function shadowCss(layers: ShadowLayer[]): string {
  return layers
    .map((l) => {
      const parts: string[] = [];
      if (l.inset) parts.push('inset');
      parts.push(`${l.x}px`, `${l.y}px`, `${l.blur}px`);
      if (l.spread) parts.push(`${l.spread}px`);
      parts.push(l.color);
      return parts.join(' ');
    })
    .join(', ');
}

/**
 * 原型的 `--sh1`（卡片标准阴影）。
 *
 * `样式/design-tokens.css` L21：
 * ```css
 * #app{--sh1:0 1px 2px rgba(16,32,72,.06),0 4px 12px rgba(16,32,72,.06);
 *      --sh2:0 2px 4px rgba(16,32,72,.06),0 10px 24px rgba(16,32,72,.10);
 *      --hl:inset 0 1px 0 rgba(255,255,255,.9)}
 * #app[data-theme=dark]{--sh1:0 1px 2px rgba(0,0,0,.5),0 6px 16px rgba(0,0,0,.35);
 *      --sh2:0 2px 6px rgba(0,0,0,.5),0 12px 28px rgba(0,0,0,.45);
 *      --hl:inset 0 1px 0 rgba(255,255,255,.06)}
 * ```
 */
export function sh1Layers(isDark: boolean): ShadowLayer[] {
  return isDark
    ? [
        { x: 0, y: 1, blur: 2, color: 'rgba(0,0,0,0.5)' },
        { x: 0, y: 6, blur: 16, color: 'rgba(0,0,0,0.35)' },
      ]
    : [
        { x: 0, y: 1, blur: 2, color: 'rgba(16,32,72,0.06)' },
        { x: 0, y: 4, blur: 12, color: 'rgba(16,32,72,0.06)' },
      ];
}

/** 原型的 `--sh2`（浮层 / 弹层阴影） */
export function sh2Layers(isDark: boolean): ShadowLayer[] {
  return isDark
    ? [
        { x: 0, y: 2, blur: 6, color: 'rgba(0,0,0,0.5)' },
        { x: 0, y: 12, blur: 28, color: 'rgba(0,0,0,0.45)' },
      ]
    : [
        { x: 0, y: 2, blur: 4, color: 'rgba(16,32,72,0.06)' },
        { x: 0, y: 10, blur: 24, color: 'rgba(16,32,72,0.10)' },
      ];
}

/** 原型的 `--hl`（顶部高光内阴影） */
export function hlLayers(isDark: boolean): ShadowLayer[] {
  return [
    { x: 0, y: 1, blur: 0, color: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.9)', inset: true },
  ];
}

/**
 * 卡片标准阴影 = `var(--sh1), var(--hl)`。
 *
 * `.fcard` / `.fhero`（white 主题）/ `.blk` 等统一使用。
 */
export function cardShadowCss(isDark: boolean): string {
  return shadowCss([...sh1Layers(isDark), ...hlLayers(isDark)]);
}

/**
 * 浮层标准阴影 = `var(--sh2), var(--hl)`。
 */
export function elevatedShadowCss(isDark: boolean): string {
  return shadowCss([...sh2Layers(isDark), ...hlLayers(isDark)]);
}

/**
 * 单层阴影 —— 用于强调光晕（如按钮 `0 6px 14px var(--glow)`）。
 *
 * @param spread 扩展半径（可为负，如原型 `.fhero` 的 `0 10px 24px -8px var(--glow)`）
 */
export function glowShadowCss(color: string, y = 6, blur = 14, spread = 0): string {
  return shadowCss([{ x: 0, y, blur, color, spread }]);
}

/* ------------------------------------------------------------------ *
 * RN 原生端的阴影表达
 * ------------------------------------------------------------------ */

/**
 * ⚠️ **不要**与 `boxShadow` 同时使用 RN 的 `shadowColor / shadowOffset /
 *    shadowRadius / shadowOpacity`。
 *
 * 原因（实测 RNW `StyleSheet/preprocess.js` L144-149）：
 * ```js
 * if (style.shadowColor != null || style.shadowOffset != null || ...) {
 *   nextStyle.boxShadow = createBoxShadowValue(style);   // ← 单层
 * }
 * ...
 * else if (prop === 'boxShadow') {
 *   nextStyle.boxShadow = boxShadow ? _value + ', ' + boxShadow : _value;  // ← 追加
 * }
 * ```
 * 即：RNW 会把 legacy shadow 也转成 boxShadow 并**追加到 `boxShadow` 后面**，
 * 导致渲染出「原型阴影 + 多余一层」的复合阴影（实测 Ipo 页 FCard 多出
 * `rgba(16, 16, 72, 0.06) 0px 4px 12px 0px`）。
 *
 * ✅ 正确做法：**只用 `boxShadow`**。
 * - Web（RNW）：`boxShadow` 字符串 → 完整多层 + inset，与原型像素级一致。
 * - 原生（iOS/Android，RN 0.88+）：`boxShadow` 原生支持
 *   （`Libraries/StyleSheet/processBoxShadow.js`），同样可表达多层与 inset。
 *
 * 因此本项目**统一使用 `boxShadow`**，不再写 legacy shadow 属性。
 */

/**
 * 构造一个「卡片阴影」样式对象 —— 只含 `boxShadow`。
 *
 * @param isDark 是否深色主题
 * @param variant 阴影档位：`card`（`--sh1 + --hl`）/ `elevated`（`--sh2 + --hl`）
 */
export function shadowStyle(
  isDark: boolean,
  variant: 'card' | 'elevated' = 'card',
): { boxShadow: string } {
  return {
    boxShadow:
      variant === 'card' ? cardShadowCss(isDark) : elevatedShadowCss(isDark),
  };
}
