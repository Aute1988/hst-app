/**
 * 功能页通用表单组件
 *
 * 对应原型 `样式/components.css` 中的：
 *   .fcard / .fsh  卡片与字段标题
 *   .opts / .chip  选项按钮组
 *   .amt           金额输入
 *   .kvr           键值行
 *   .tbl / .tr     数据表格
 *   .steps         步骤条
 *   .fnote         提示条
 *   .mini          小号按钮
 */
import React from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  ScrollView,
  ViewStyle,
  TextStyle,
  Animated,
  Modal,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '../theme/ThemeContext';
import {
  cardShadowCss,
  glowShadowCss,
  sh1Layers,
  shadowCss,
} from '../theme/shadows';
import { useToggleKnob } from '../hooks/useAnimations';
import { ScalePressable, ShiftPressable } from './press';
import { 显示密码, 隐藏密码 } from '../icons/generated';
import { ToastHost } from './toast';

/**
 * 与透明色混合（近似 `color-mix(in srgb, c N%, transparent)`）
 */
function mixAlpha(color: string, alpha: number): string {
  const hex = color.replace('#', '');
  if (hex.length !== 6) return color;
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/* ------------------------------------------------------------------ *
 * 下拉选择器 —— 对应原型原生 `<select>`（表单行内单行文字 + 系统箭头）
 *
 * 原型 `组件/开户/31_开户步骤1·实名认证.html`：
 *   `<select id="f4">
 *      <option>综合账户（A股+港股+美股）</option>
 *      …
 *    </select>`
 * —— 位于 `.form label` 行内（标签 96px + 值左对齐），行高 56px。
 *
 * RN 无 `<select>`，此处用「只读行 + 底部弹层」等价实现。
 * ------------------------------------------------------------------ */
export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { label: string; value: T }[];
  onChange: (v: T) => void;
}) {
  const { colors, fontScale } = useTheme();
  const [open, setOpen] = React.useState(false);
  const current = options.find((o) => o.value === value);

  return (
    <>
      <View style={[st.selectRow, { borderBottomColor: colors.line }]}>
        <Text
          style={{
            width: 96,
            color: colors.isDark ? '#C9D6EA' : '#333333',
            fontSize: 16 * fontScale,
          }}
        >
          {label}
        </Text>
        <ScalePressable
          onPress={() => setOpen(true)}
          scale={0.99}
          duration={120}
          style={st.selectValueWrap}
          accessibilityRole="button"
        >
          <Text
            numberOfLines={1}
            style={{ flex: 1, color: colors.t1, fontSize: 16 * fontScale }}
          >
            {current?.label ?? value}
          </Text>
          {/* 系统下拉箭头（chevron-down） */}
          <Text style={{ color: colors.t3, fontSize: 14 * fontScale, marginLeft: 8 }}>
            ▾
          </Text>
        </ScalePressable>
      </View>

      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <Pressable style={st.selectMask} onPress={() => setOpen(false)}>
          <Pressable style={[st.selectSheet, { backgroundColor: colors.card }]}>
            {options.map((o) => {
              const active = o.value === value;
              return (
                <ScalePressable
                  key={o.value}
                  onPress={() => {
                    onChange(o.value);
                    setOpen(false);
                  }}
                  scale={0.99}
                  duration={100}
                  style={[st.selectOption, { borderBottomColor: colors.line }]}
                >
                  <Text
                    style={{
                      color: active ? colors.ac : colors.t1,
                      fontSize: 16 * fontScale,
                      fontWeight: active ? '600' : '400',
                    }}
                  >
                    {o.label}
                  </Text>
                </ScalePressable>
              );
            })}
          </Pressable>

          {/* ⭐ 2026-11-15：Toast 渲染在 Modal 内部、且是**最后一个子节点** ——
              1) Android Dialog / iOS presented VC 是独立窗口 ⇒ Modal 外的 Toast 会被遮住；
              2) RN 里后渲染的兄弟节点在上层 ⇒ 放最后才能盖住遮罩和选项框。 */}
          <ToastHost modal />
        </Pressable>
      </Modal>
    </>
  );
}

/* ------------------------------------------------------------------ *
 * 选项按钮组（.opts + .chip）
 * ------------------------------------------------------------------ */

export function Chip({
  label,
  active,
  onPress,
  style,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
  style?: ViewStyle;
}) {
  const { colors, fontScale } = useTheme();
  /**
   * 原型（样式/components.css:803-805）：
   *   `#app .chip { flex:none; display:inline-flex; align-items:center; justify-content:center;
   *                min-height:30px; padding:0 14px; border-radius:15px; background:#F3F5F8;
   *                border:1px solid transparent; color:#4A5468; font-size:13px; font-weight:500;
   *                line-height:1; transition:background .15s,color .15s,border-color .15s,transform .1s }`
   *   `#app .chip:active { transform:scale(.96) }`
   *   `#app .chip.on { background:var(--tint); border-color:var(--ac); color:var(--ac); font-weight:600 }`
   * 注意 `border:1px solid transparent` —— 未选中态边框宽度也是 1px（仅颜色透明）。
   */
  return (
    <ScalePressable
      onPress={onPress}
      scale={0.96}
      duration={100}
      style={[
        st.chip,
        {
          backgroundColor: active ? colors.tint : colors.isDark ? '#18223A' : '#F3F5F8',
          borderColor: active ? colors.ac : 'transparent',
        },
        style,
      ]}
    >
      <Text
        style={{
          color: active ? colors.ac : colors.isDark ? '#9AA8C2' : '#4A5468',
          fontSize: 13 * fontScale,
          fontWeight: active ? '600' : '500',
        }}
      >
        {label}
      </Text>
    </ScalePressable>
  );
}

export function ChipGroup({
  options,
  value,
  onChange,
  style,
}: {
  options: { label: string; value: string }[];
  value: string;
  onChange: (v: string) => void;
  style?: ViewStyle;
}) {
  return (
    <View style={[st.chipRow, style]}>
      {options.map((o) => (
        <Chip
          key={o.value}
          label={o.label}
          active={o.value === value}
          onPress={() => onChange(o.value)}
        />
      ))}
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 分段切换（.seg）—— 原型中的白底圆角药丸组
 * ------------------------------------------------------------------ */

export function SegRow<T extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: { label: string; value: T }[];
  value: T;
  onChange: (v: T) => void;
  style?: ViewStyle;
}) {
  const { colors, fontScale } = useTheme();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      /**
       * ⚠️ RN 横向 ScrollView 的 contentContainer 默认在**交叉轴（垂直方向）拉伸**子项，
       * 导致药丸被撑成整行高（实测 410px，原型仅 31px）。
       * 原型 `.seg` 是 `display:flex` 且子项 `flex:none`，高度由内容决定。
       * 故必须显式 `alignItems:'center'` 让药丸保持自身高度。
       */
      contentContainerStyle={[st.segRow, style]}
      style={st.segScroll}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <ScalePressable
            key={o.value}
            onPress={() => onChange(o.value)}
            scale={0.96}
            duration={100}
            style={[
              st.segItem,
                active
                  ? /**
                   * 原型 `.seg span.on { background:var(--ac); color:#fff; box-shadow:0 4px 10px var(--glow) }`
                   * —— 选中项使用强调色光晕阴影（`--glow`），不是 `--sh1`。
                   * 实测运行期（white）：`rgba(20, 28, 45, 0.14) 0px 4px 10px 0px`。
                   */
                  {
                    backgroundColor: colors.ac,
                    /**
                     * ⚠️ 只用 `boxShadow`，不写 legacy `shadow*` ——
                     *    否则 RNW 会把 legacy shadow 追加成多余的一层。
                     *    （详见 `theme/shadows.ts` 的说明）
                     */
                    boxShadow: glowShadowCss(colors.glow, 4, 10),
                  }
                  : /**
                   * 原型 `.seg span { background:#fff; color:#677085; box-shadow:var(--sh1) }`
                   * —— 未选中项是 `--sh1` 两段（`0 1px 2px rgba(16,32,72,.06)`,
                   * `0 4px 12px rgba(16,32,72,.06)`），实测运行期正是这两段。
                   */
                  {
                    backgroundColor: colors.card,
                    boxShadow: shadowCss(sh1Layers(colors.isDark)),
                  },
            ]}
          >
            <Text
              style={{
                /* 原型 `.seg span { color:#677085 }` / `.seg span.on { color:#fff }`
                 * ⚠️ 原型 `.seg span` **未设置 font-weight**（继承 400），
                 *   `.seg span.on` 也没有加粗 → 选中项字重必须保持 400。
                 *
                 * ⚠️ 暗夜主题覆盖：
                 *   `#app[data-theme=dark] :is(…,.seg span:not(.on),…){ color:var(--t1) }`
                 *   → 暗色下未选中药丸文字用 `--t1`（`#E6EEFA`），而非硬编码 `#677085`。 */
                color: active ? '#FFFFFF' : colors.isDark ? colors.t1 : '#677085',
                fontSize: 12.5 * fontScale,
                fontWeight: '400',
              }}
            >
              {o.label}
            </Text>
          </ScalePressable>
        );
      })}
    </ScrollView>
  );
}

/* ------------------------------------------------------------------ *
 * 内嵌分段组（.segs）—— 灰底白块的紧凑切换器
 * ------------------------------------------------------------------ */

export function SegGroup<T extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: { label: string; value: T }[];
  value: T;
  onChange: (v: T) => void;
  style?: ViewStyle;
}) {
  const { colors, fontScale } = useTheme();
  return (
    <View
      style={[
        st.segsWrap,
        { backgroundColor: colors.isDark ? '#18223A' : '#F1F3F7' },
        style,
      ]}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <ScalePressable
            key={o.value}
            onPress={() => onChange(o.value)}
            scale={0.96}
            duration={100}
            style={[
              st.segsItem,
              active && {
                backgroundColor: colors.card,
                /**
                 * 原型 `.segs span.on{ background:#fff; color:var(--ink);
                 *   box-shadow:var(--sh1); font-weight:600 }`
                 *
                 * `--sh1` 是**两段**阴影 —— RN legacy shadow 只能表达单层，
                 * 必须用 `boxShadow`（见 `theme/shadows.ts`）。
                 */
                boxShadow: shadowCss(sh1Layers(colors.isDark)),
              },
            ]}
          >
            <Text
              style={{
                /** 原型 `.segs span{ color:#677085 }` / `.segs span.on{ color:var(--ink) }` */
                color: active ? colors.ink : '#677085',
                fontSize: 12 * fontScale,
                fontWeight: active ? '600' : '400',
              }}
            >
              {o.label}
            </Text>
          </ScalePressable>
        );
      })}
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 字段标题（.fsh）
 * ------------------------------------------------------------------ */

export function FieldLabel({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  const { colors, fontScale } = useTheme();
  /**
   * 原型 `.fsh { font-size:13px; font-weight:600; margin-bottom:8px; color:var(--ink) }`（components.css:641）
   * 注意用的是 `--ink`（主题墨色），不是 `--t1`（主文字色）。
   */
  return (
    <Text style={[st.fieldLabel, { color: colors.ink, fontSize: 13 * fontScale }, style]}>
      {children}
    </Text>
  );
}

/* ------------------------------------------------------------------ *
 * 金额输入（.amt）
 * ------------------------------------------------------------------ */

export function AmountInput({
  value,
  onChangeText,
  placeholder = '请输入金额',
  right,
  style,
  /**
   * 上外边距（px）。
   *
   * ⚠️ **CSS 外边距合并**：原型的 `.amt{ margin:4px 0 10px }` 与**前一个兄弟**
   *    的 `margin-bottom` 会**合并**（取较大值）。
   *    RN 不合并 → 必须由调用方传入**合并后的结果**：
   *      - 前一个兄弟是 `.fsh`（margin-bottom:8px）→ 传 `0`（合并结果 = 8）
   *      - 前一个兄弟是 `.opts`（无 margin）→ 传 `4`
   */
  marginTop = 4,
}: {
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  /** 右侧附加内容（如「全部提取」） */
  right?: React.ReactNode;
  style?: ViewStyle;
  marginTop?: number;
}) {
  const { colors, fontScale } = useTheme();
  /**
   * 原型（样式/components.css:678, 842）：
   *   `.amt { display:flex; align-items:center; border-bottom:1px solid #EEF0F4; margin:4px 0 10px }`
   *   `.amt input { flex:1; font-size:24px; font-weight:600; padding:8px 0; width:100% }`
   *   `.amt .wd-all { flex:none; margin-left:10px; font-size:14px; font-weight:600; color:var(--ac) }`
   */
  return (
    <View
      style={[
        st.amountRow,
        { borderBottomColor: '#EEF0F4', marginTop },
        style,
      ]}
    >
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.t3}
        keyboardType="decimal-pad"
        style={[
          st.amountInput,
          { color: colors.t1, fontSize: 24 * fontScale },
        ]}
      />
      {right}
    </View>
  );
}
/* ------------------------------------------------------------------ *
 * 键值行（.kvr）
 * ------------------------------------------------------------------ */

export function KeyValueRow({
  label,
  value,
  valueColor,
  bold,
  /** 数值使用 `.num` 样式（letter-spacing .2px + tabular-nums） */
  num,
  style,
}: {
  label: string;
  value: React.ReactNode;
  valueColor?: string;
  bold?: boolean;
  /** 对应原型的 `<span class="num">` */
  num?: boolean;
  style?: ViewStyle;
}) {
  const { colors, fontScale } = useTheme();
  /**
   * 原型（样式/components.css:659）：
   *   `.kvr { display:flex; justify-content:space-between; gap:12px; padding:7px 0; font-size:12.5px }`
   *   `.kvr>b { font-weight:400; color:#98A1B2; flex:none }`   ← 左侧标签，弱色
   *   `.kvr>span { text-align:right }`                          ← 右侧数值
   */
  return (
    <View style={[st.kvRow, style]}>
      <Text style={[st.kvKey, { color: '#98A1B2', fontSize: 12.5 * fontScale }]}>
        {label}
      </Text>
      {typeof value === 'string' || typeof value === 'number' ? (
        <Text
          style={[
            st.kvValue,
            {
              color: valueColor ?? colors.t1,
              fontSize: 12.5 * fontScale,
              fontWeight: bold ? '600' : '400',
              /**
               * ⚠️ 原型 `<span class="num">` → `letter-spacing:.2px;
               *    font-variant-numeric:tabular-nums`。
               */
              ...(num
                ? { letterSpacing: 0.2, fontVariant: ['tabular-nums' as const] }
                : null),
            },
          ]}
        >
          {value}
        </Text>
      ) : (
        value
      )}
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 提示条（.fnote）
 * ------------------------------------------------------------------ */

export function Note({ children }: { children: React.ReactNode }) {
  const { colors, fontScale } = useTheme();
  return (
    <View style={[st.note, { backgroundColor: colors.tint }]}>
      {/**
       * 原型 `components.css` L640：
       *   `.fnote{ margin:10px 12px 0; padding:8px 12px; border-radius:10px;
       *            background:var(--tint); color:var(--ink); font-size:11.5px; line-height:1.5 }`
       * —— 文字色是 `var(--ink)`（**不是** `--t2`）。
       */}
      <Text style={{ color: colors.ink, fontSize: 11.5 * fontScale, lineHeight: 17.25 }}>
        {children}
      </Text>
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 小按钮（.mini）
 * ------------------------------------------------------------------ */

/**
 * 小按钮（`.mini`）
 *
 * 原型 `components.css` L651：
 * ```css
 * .mini{ font-style:normal; flex:none; padding:3px 10px; border-radius:12px;
 *        border:1px solid var(--ac); color:var(--ac); font-size:11.5px;
 *        cursor:pointer; display:inline-block }
 * .mini.off{ border-color:#ddd; color:#aaa }
 * ```
 *
 * ⚠️ 默认是**强调色描边**（`--ac`），只有 `.mini.off` 才是灰色 —— 故此处
 *    不再使用「active = 强调色」的旧语义，改为 `off = 灰色`。
 *
 * ⭐ **2026-11-16** —— 新增 `solid`：**渐变填充**的小药丸。
 *
 * 背景：用户反馈「去认缴的按钮太单调了」⇒ 描边空心按钮在白卡片上视觉权重太弱。
 *   而「申购」按钮是**渐变填充**的（`.fbtn` → `var(--acg)`）⇒ 用户要求「跟申购一样」。
 *
 * ⇒ `solid` 时：底色 = `--acg` 渐变、文字转白、去掉描边，
 *   但**保留 `.mini` 的尺寸**（`padding:3px 10px / radius:12 / 11.5px`）
 *   —— 它是**行内**按钮，不能变成 `.fbtn` 那种通栏大按钮。
 */
export function MiniButton({
  label,
  onPress,
  off = false,
  solid = false,
  style,
}: {
  label: string;
  onPress?: () => void;
  /** 灰色弱化态（对应原型 `.mini.off`） */
  off?: boolean;
  /**
   * ⭐ **渐变填充**（2026-11-16）—— 强调色渐变底 + 白字，
   * 与 `.fbtn`（申购按钮）同一套视觉语言，但保留行内小尺寸。
   */
  solid?: boolean;
  style?: ViewStyle;
}) {
  const { colors, fontScale } = useTheme();

  if (solid) {
    return (
      <ShiftPressable onPress={onPress} style={[st.miniSolidWrap, style]}>
        <LinearGradient
          colors={[colors.ac, colors.ac2]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={[
            st.miniSolid,
            {
              /**
               * ⚠️ 只用 `boxShadow`（不写 legacy `shadow*`）——
               *    否则 RNW 会把 legacy shadow 追加成多余的一层。
               */
              boxShadow: glowShadowCss(colors.glow, 4, 10),
            },
          ]}
        >
          <Text style={{ color: '#FFFFFF', fontSize: 11.5 * fontScale }}>{label}</Text>
        </LinearGradient>
      </ShiftPressable>
    );
  }

  return (
    <ShiftPressable
      onPress={onPress}
      style={[
        st.mini,
        {
          borderColor: off ? '#DDDDDD' : colors.ac,
          backgroundColor: 'transparent',
        },
        style,
      ]}
    >
      <Text
        style={{
          color: off ? '#AAAAAA' : colors.ac,
          fontSize: 11.5 * fontScale,
        }}
      >
        {label}
      </Text>
    </ShiftPressable>
  );
}

/* ------------------------------------------------------------------ *
 * 进度条（.prog）
 * ------------------------------------------------------------------ */

export function ProgressBar({ percent }: { percent: number }) {
  const { colors } = useTheme();
  const pct = Math.max(0, Math.min(100, percent));
  return (
    <View style={[st.progTrack, { backgroundColor: colors.isDark ? '#18223A' : '#EEF0F4' }]}>
      <View
        style={[
          st.progFill,
          { width: `${pct}%`, backgroundColor: colors.ac },
        ]}
      />
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 横向柱状条（.hbar）
 * ------------------------------------------------------------------ */

export function HBar({
  label,
  value,
  ratio,
  color,
}: {
  label: string;
  value: string;
  /** 相对占比 0-100 */
  ratio: number;
  color: string;
}) {
  const { colors, fontScale } = useTheme();
  const w = Math.max(2, Math.min(100, ratio));
  /**
   * 原型最终态（样式/components.css:667-672, 769-772）：
   *   `.hbar { display:grid; grid-template-columns:64px 1fr 56px; align-items:center; gap:8px; font-size:12px; padding:5px 0 }`
   *   `.hbar div { height:6px; background:rgba(120,135,165,.08); border-radius:3px; overflow:hidden }`
   *   `.hbar i { display:block; height:100%; border-radius:3px }`
   *   `#app .hbar i.u { background:linear-gradient(90deg,color-mix(in srgb,var(--up) 25%,transparent),var(--up)) }`
   *   `#app .hbar i.d { background:linear-gradient(90deg,color-mix(in srgb,var(--down) 25%,transparent),var(--down)) }`
   *   `.hbar b { text-align:right; font-weight:600 }`
   * 注意 L769 覆盖了 L668 的 `height:10px` → 最终轨道高 6px、圆角 3px。
   */
  /** 起始色 = 主色 25% 透明（近似 `color-mix(in srgb, c 25%, transparent)`） */
  const startColor = mixAlpha(color, 0.25);
  return (
    <View style={st.hbar}>
      <Text style={{ color: colors.t2, fontSize: 12 * fontScale, width: 64 }}>
        {label}
      </Text>
      <View
        style={[
          st.hbarTrack,
          { backgroundColor: colors.isDark ? '#18223A' : 'rgba(120,135,165,0.08)' },
        ]}
      >
        <View style={[st.hbarFill, { width: `${w}%` }]}>
          {/* 渐变填充：起 25% 透明 → 终为主色 */}
          <LinearGradient
            colors={[startColor, color]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={StyleSheet.absoluteFill}
          />
        </View>
      </View>
      <Text
        style={{
          color,
          fontSize: 12 * fontScale,
          fontWeight: '600',
          width: 56,
          textAlign: 'right',
        }}
      >
        {value}
      </Text>
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 数据表格（.tbl）
 * ------------------------------------------------------------------ */

export interface TableColumn {
  /** flex 比例 */
  flex: number;
  /** 表头文案 */
  title: string;
  /** 是否右对齐（首列默认左对齐） */
  align?: 'right';
}

export function DataTable({
  columns,
  rows,
  onRowPress,
}: {
  columns: TableColumn[];
  rows: { key: string; cells: React.ReactNode[] }[];
  onRowPress?: (key: string) => void;
}) {
  const { colors, fontScale } = useTheme();

  return (
    <View>
      <View style={st.trHead}>
        {columns.map((c) => (
          <Text
            key={c.title}
            style={[
              st.thText,
              {
                flex: c.flex,
                color: '#98A1B2',
                fontSize: 11 * fontScale,
                textAlign: c.align ?? 'left',
              },
            ]}
          >
            {c.title}
          </Text>
        ))}
      </View>
      {rows.map((row) => (
        <ScalePressable
          key={row.key}
          onPress={onRowPress ? () => onRowPress(row.key) : undefined}
          scale={0.99}
          translateY={1}
          style={[st.tr, { borderTopColor: colors.line }]}
        >
          {row.cells.map((cell, i) => (
            <View key={i} style={{ flex: columns[i]?.flex ?? 1, alignItems: columns[i]?.align === 'right' ? 'flex-end' : 'flex-start' }}>
              {cell}
            </View>
          ))}
        </ScalePressable>
      ))}
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 开关（.tg）—— 42×24 圆角轨道 + 20px 滑块，切换有 .2s 位移过渡
 * ------------------------------------------------------------------ */

export function Toggle({
  value,
  onChange,
  disabled,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  const knob = useToggleKnob(value, 200);

  return (
    <Pressable
      onPress={disabled ? undefined : () => onChange(!value)}
      style={[
        st.toggle,
        {
          backgroundColor: value ? colors.ac : colors.isDark ? '#2A3856' : '#DADFE7',
          opacity: disabled ? 0.5 : 1,
        },
      ]}
    >
      <Animated.View style={[st.toggleKnob, knob]} />
    </Pressable>
  );
}
/* ------------------------------------------------------------------ *
 * 眼睛按钮（.eye）—— 显示 / 隐藏密码
 * ------------------------------------------------------------------ */

export function EyeButton({
  visible,
  onPress,
}: {
  visible: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <ScalePressable
      onPress={onPress}
      scale={0.9}
      duration={150}
      hitSlop={8}
      style={st.eye}
    >
      {/**
       * 原型 `.eye` 内是 **SVG 眼睛图标**（20×20，`stroke="currentColor"`，
       * `stroke-width:1.8`，显示态无斜杠、隐藏态带 `M3 3l18 18` 斜杠）。
       * —— 复用 `src/icons/generated/` 中由原型 SVG 直接转换的 `显示密码` / `隐藏密码`。
       * 颜色：`.eye{ color:#A3ABBA }` → `.eye.on{ color:var(--ac) }`
       */}
      {visible ? (
        <显示密码 width={20} height={20} color={colors.ac} />
      ) : (
        <隐藏密码 width={20} height={20} color="#A3ABBA" />
      )}
    </ScalePressable>
  );
}

/* ------------------------------------------------------------------ *
 * 步骤条（.steps）
 * ------------------------------------------------------------------ */

export function StepsBar({
  steps,
  current,
}: {
  steps: string[];
  /** 当前到达的步骤索引（<= current 的步骤为激活态） */
  current: number;
}) {
  const { colors, fontScale } = useTheme();
  return (
    <View style={st.steps}>
      {steps.map((s, i) => {
        const on = i <= current;
        return (
          <View key={s} style={st.stepItem}>
            {i > 0 && (
              <View
                style={[
                  st.stepLine,
                  { backgroundColor: on ? colors.ac : colors.isDark ? '#18223A' : '#EEF0F4' },
                ]}
              />
            )}
            <View
              style={[
                st.stepDot,
                {
                  backgroundColor: on ? colors.ac : colors.isDark ? '#18223A' : '#EEF0F4',
                },
              ]}
            >
              <Text
                style={{
                  color: on ? '#FFFFFF' : colors.t3,
                  fontSize: 12 * fontScale,
                  fontWeight: '600',
                }}
              >
                {i < current ? '✓' : i + 1}
              </Text>
            </View>
            <Text
              style={{
                color: on ? colors.ac : colors.t3,
                fontSize: 13 * fontScale,
                marginTop: 6,
              }}
            >
              {s}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 密码强度条（.pwm）
 * ------------------------------------------------------------------ */

export function PasswordMeter({ score, empty }: { score: 0 | 1 | 2 | 3; /** 输入框为空（原型 `data-s=""`）：全段灰、无标签 */ empty?: boolean }) {
  const { fontScale, down, up } = useTheme();
  const labels = ['太弱', '弱', '中', '强'];
  /**
   * 原型 `components.css` L858-861（最终态）：
   *   `.pwm i{ flex:1; height:3px; border-radius:2px; background:#E6E9EF }`
   *   `.pwm[data-s="0"] i:nth-child(1), .pwm[data-s="1"] i:nth-child(1){ background:var(--up) }`
   *   `.pwm[data-s="2"] i:nth-child(-n+2){ background:#E8A33A }`
   *   `.pwm[data-s="3"] i{ background:var(--down) }`
   *
   * 注意：
   *   - score 0 / 1 时**仅第 1 段**为 `var(--up)`（红），其余段保持灰 `#E6E9EF`；
   *   - score 2 时**前 2 段**为 `#E8A33A`；
   *   - score 3 时**全部 3 段**为 `var(--down)`（绿）。
   */
  const barColor = (i: number): string => {
    if (empty) return '#E6E9EF';
    if (score === 0 || score === 1) return i === 0 ? up : '#E6E9EF';
    if (score === 2) return i <= 1 ? '#E8A33A' : '#E6E9EF';
    return down;
  };
  return (
    <View style={st.pwmRow}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={[st.pwmBar, { backgroundColor: barColor(i) }]} />
      ))}
      <Text style={{ color: '#98A1B2', fontSize: 11 * fontScale, width: 34, textAlign: 'right' }}>
        {empty ? '' : labels[score]}
      </Text>
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 水平滚动容器（用于宽表）
 * ------------------------------------------------------------------ */

export function HScroll({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={style}
    >
      {children}
    </ScrollView>
  );
}

/* ------------------------------------------------------------------ *
 * 统计格（.frow3 / .kv4）
 * ------------------------------------------------------------------ */

export function StatRow({
  items,
  style,
}: {
  items: { label: string; value: string; valueColor?: string }[];
  style?: ViewStyle;
}) {
  const { colors, fontScale } = useTheme();
  return (
    <View style={[st.statRow, style]}>
      {items.map((it) => (
        <View key={it.label} style={st.statItem}>
          <Text style={{ color: colors.t3, fontSize: 10.5 * fontScale }}>
            {it.label}
          </Text>
          <Text
            style={{
              color: it.valueColor ?? colors.t1,
              fontSize: 13.5 * fontScale,
              fontWeight: '600',
              marginTop: 3,
              fontVariant: ['tabular-nums'], letterSpacing: 0.2,
            }}
          >
            {it.value}
          </Text>
        </View>
      ))}
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 功能页卡片（.fcard）
 *
 * 原型 `样式/components.css` L626：
 *   `.fcard{ margin:10px 12px 0; background:#fff; border-radius:14px;
 *            box-shadow:var(--sh1),var(--hl); overflow:hidden }`
 * L719（暗夜主题）：
 *   `#app[data-theme=dark] :is(.fcard,...){ background:var(--card); color:var(--t1) }`
 *
 * `--sh1` = `0 1px 2px rgba(16,32,72,.06), 0 4px 12px rgba(16,32,72,.06)`
 * `--hl`  = `inset 0 1px 0 rgba(255,255,255,.9)`（暗夜 `rgba(255,255,255,.06)`）
 *
 * —— RN 无法表达 inset 高光，用一层 1px 高的绝对定位 View 等价实现；
 *    描边用 1px（原型 `.fcard` 无显式 border，故不加 borderWidth，
 *    仅保留 `--hl` 内高光 —— 见下方 `hl` 处理）。
 * ------------------------------------------------------------------ */
export function FCard({
  children,
  style,
  /** 内边距（原型 `.fp{ padding:14px }`；表格类卡片传 0） */
  padded = false,
}: {
  children: React.ReactNode;
  style?: ViewStyle;
  padded?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        st.fcard,
        {
          backgroundColor: colors.card,
          /**
           * ⚠️ 原型 `.fcard` **无描边** —— 实测运行期 `border: 0px none rgb(34,34,34)`。
           *
           * `1px solid rgba(255,255,255,.6)` 只作用于
           * `.blk/.loginbar/.lbar/.mgrid/.menu/.theme-card/.erp`
           * （`样式/components.css` L546），**不含 `.fcard`**。
           * 立体感完全由 `box-shadow: var(--sh1), var(--hl)` 提供。
           */
          borderWidth: 0,
          /**
           * ⚠️ 原型 `.fcard{ box-shadow: var(--sh1), var(--hl) }` 是**多层 + 含 inset**：
           *   `--sh1: 0 1px 2px rgba(16,32,72,.06), 0 4px 12px rgba(16,32,72,.06)`
           *   `--hl : inset 0 1px 0 rgba(255,255,255,.9)`
           *
           * RN 的 `shadowColor/Offset/Radius/Opacity` 只能表达**单层外投影**，
           * 无法表达 inset → 必须用 `boxShadow` 才能 1:1 复刻。
           *
           * ⚠️ **不可**同时写 legacy `shadow*` 属性 —— RNW 会把它们转成 boxShadow
           *    并追加到 `boxShadow` 后面，产生多余的复合阴影（详见 theme/shadows.ts）。
           */
          boxShadow: cardShadowCss(colors.isDark),
        },
        padded && st.fcardPadded,
        style,
      ]}
    >
      {children}
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 区块标题（复用 ui.tsx 的 SectionHeader 语义，这里提供轻量版）
 * ------------------------------------------------------------------ */

export function CardTitle({ children }: { children: React.ReactNode }) {
  const { colors, fontScale } = useTheme();
  return (
    <Text style={[st.cardTitle, { color: colors.t1, fontSize: 13 * fontScale }]}>
      {children}
    </Text>
  );
}

/* ------------------------------------------------------------------ *
 * 样式
 * ------------------------------------------------------------------ */

const st = StyleSheet.create({
  /* `.form label`（下拉选择器行）—— 原型 L300：padding `0 16px`、高 56px、1px 下边框 */
  selectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 56,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
  },
  selectValueWrap: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  selectMask: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  selectSheet: {
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingVertical: 8,
  },
  selectOption: {
    paddingHorizontal: 16,
    height: 52,
    justifyContent: 'center',
    borderBottomWidth: 1,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    minHeight: 30,
    paddingHorizontal: 14,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    lineHeight: 13,
  },

  segRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 12,
    /**
     * 交叉轴不拉伸 —— 否则药丸被撑成整行高。
     * （原型 `.seg span { flex:none }`，高度由内容决定）
     */
    alignItems: 'center',
  },  /** 横向滚动容器本身高度由内容决定，不参与纵向拉伸 */
  segScroll: { flexGrow: 0 },
  segItem: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    flexGrow: 0,
    flexShrink: 0,
  },

  /**
   * 原型 `.segs{ display:flex; background:#F1F3F7; border-radius:8px; padding:2px; flex:none }`
   *
   * ⚠️ `flex:none` —— 必须**右对齐**（原型 `.frow` 是 `display:flex`，
   *    `.nm` 为 `flex:1`，`.segs` 在其后自然靠右）。
   *    RN 中 `flex:0` 会让子项宽度塌缩 → 必须给 `flexShrink:0` + `flexGrow:0`。
   */
  segsWrap: {
    flexDirection: 'row',
    borderRadius: 8,
    padding: 2,
    flexGrow: 0,
    flexShrink: 0,
  },
  segsItem: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    flexGrow: 0,
    flexShrink: 0,
  },

  fieldLabel: {
    fontWeight: '600',
    marginBottom: 8,
  },

  /** 原型 `.amt { display:flex; align-items:center; border-bottom:1px solid #EEF0F4; margin:4px 0 10px }` */
  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    marginTop: 4,
    marginBottom: 10,
  },
  /** 原型 `.amt input { flex:1; font-size:24px; font-weight:600; padding:8px 0; width:100% }` */
  amountInput: {
    flex: 1,
    fontWeight: '600',
    paddingVertical: 8,
    outlineWidth: 0,
    /**
     * ⚠️ **必须显式写 `width: 100%`**：
     *   原型 `.amt input{ width:100% }` 是**确定宽度** → CSS flex 的
     *   `min-width:auto` 计算为 0 → input 宽度 = 容器宽（338px）。
     *   RN 的 `flex:1` 只给 flex-basis:0，但浏览器的 `min-width:auto`
     *   仍按 `<input size=20>` 的**固有宽度**兜底 → 实测 351px（溢出 13px）。
     *   写死 `width: 100%` + `minWidth: 0` 后与原型一致。
     */
    width: '100%',
    minWidth: 0,
  },

  kvRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 7,
  },
  kvKey: {},
  kvValue: { textAlign: 'right' },

  note: {
    marginHorizontal: 12,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },

  /** 原型 `.fcard{ margin:10px 12px 0; border-radius:14px; overflow:hidden }` */
  fcard: {
    marginHorizontal: 12,
    marginTop: 10,
    borderRadius: 14,
    overflow: 'hidden',
  },
  /** 原型 `.fp{ padding:14px }` */
  fcardPadded: { padding: 14 },

  mini: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
  },

  /**
   * ⭐ **2026-11-16** —— `MiniButton` 的**渐变填充**（`solid`）变体。
   *
   * ⚠️ `padding` 挂在**外层** `miniSolidWrap` 上，
   *    内层 `miniSolid` 只负责渐变底 + 圆角 + 文字居中 ——
   *    否则渐变会盖住 padding，文字贴边。
   */
  miniSolidWrap: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
  },
  miniSolid: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },

  progTrack: {
    height: 4,
    borderRadius: 3,
    overflow: 'hidden',
    marginTop: 8,
  },
  progFill: { height: '100%', borderRadius: 3 },

  hbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 5,
  },
  /** 原型最终态 `.hbar div { height:6px; background:rgba(120,135,165,.08); border-radius:3px }` */
  hbarTrack: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  /** 原型 `.hbar i { display:block; height:100%; border-radius:3px }` */
  hbarFill: { height: '100%', borderRadius: 3, overflow: 'hidden' },

  trHead: {
    flexDirection: 'row',
    paddingVertical: 9,
    paddingHorizontal: 14,
  },
  thText: {},
  tr: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderTopWidth: 1,
  },

  statRow: {
    flexDirection: 'row',
  },
  statItem: { flex: 1 },

  cardTitle: { fontWeight: '600' },

  /* 开关 */
  toggle: {
    width: 42,
    height: 24,
    borderRadius: 12,
    justifyContent: 'center',
  },
  toggleKnob: {
    position: 'absolute',
    left: 2,
    top: 2,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    /**
     * ⚠️ **必须用 `boxShadow`** —— legacy `shadow*` + `elevation`
     *    在 Android 上会渲染成系统黑色阴影（用户实测反馈）。
     */
    boxShadow: '0px 2px 4px rgba(0,0,0,0.2)',
  },

  /* 眼睛按钮 */
  eye: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -6,
  },

  /* 步骤条 */
  steps: {
    flexDirection: 'row',
    paddingVertical: 18,
    paddingHorizontal: 16,
  },
  stepItem: {
    flex: 1,
    alignItems: 'center',
  },
  stepLine: {
    position: 'absolute',
    top: 13,
    right: '50%',
    width: '100%',
    height: 2,
    /**
     * ⚠️ 两端各缩进 13px（= 圆半径）—— 让连接线**停在圆边缘**，
     *    不会横穿圆心。
     *    （原型靠 `z-index` 让圆盖住线，RN 的 absolute 定位画在普通兄弟之上，
     *      且 Android 上 zIndex 排序不可靠 ⇒ 用缩进等效实现。）
     */
    marginHorizontal: 13,
  },
  stepDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* 密码强度 */
  pwmRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingTop: 6,
  },
  pwmBar: {
    flex: 1,
    height: 3,
    borderRadius: 2,
  },
});

export type { TextStyle };
