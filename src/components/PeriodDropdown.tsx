/**
 * K 线周期下拉选择器（2026-11-14 用户要求）
 *
 * > 「多加上15分钟，半小时，1小时4小时线，做一个下拉选择。在月K后面」
 *
 * ## 设计
 *
 * 周期栏（`分时 / 五日 / 日K / 周K / 月K`）后面放一个 **`分钟线 ▾`** 按钮：
 *
 * ```
 * 分时  五日  日K  周K  月K  │ 分钟线 ▾
 *                              └─ 展开下拉：15分钟 / 30分钟 / 60分钟 / 4小时
 * ```
 *
 * - 选中某一项后，按钮文字变成该周期名（如 `15分钟 ▾`）并高亮；
 * - 再点一次按钮 ⇒ 收起下拉；
 * - 点下拉外面 ⇒ 收起。
 *
 * ## 两种渲染模式（`mode`）
 *
 * | 模式 | 用在哪 | 原因 |
 * |---|---|---|
 * | **`modal`**（默认） | 个股详情页 | 周期栏在 `ScrollView` 内，绝对定位的下拉会被父容器裁剪（Web `overflow:hidden`）⇒ 用 `Modal` 独立层 + `measureInWindow` 定位 |
 * | **`inline`** | **横屏页** | 横屏页整页是 `transform: rotate(90deg)`，**`Modal` 不跟着旋转** ⇒ 菜单会跑到错误位置 ⇒ 改为在旋转容器内**绝对定位** |
 */
import React, { useCallback, useRef, useState } from 'react';
import { View, Text, Pressable, Modal, StyleSheet } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { elevatedShadowCss } from '../theme/shadows';
import { ScalePressable } from './press';
import { ToastHost } from './toast';

/** 下拉项 */
export interface DropdownOption {
  /** 值的 key */
  key: string;
  /** 显示文字 */
  label: string;
}

export function PeriodDropdown({
  /** 当前选中的 key（空串 = 未选中任何分钟级周期） */
  value,
  /** 可选项 */
  options,
  /** 选中回调 */
  onChange,
  /** 未选中时的按钮文字 */
  placeholder = '分钟线',
  /** 按钮宽度（px） */
  width = 86,
  /**
   * 渲染模式：
   * - `modal` —— 用 `Modal` 承载（脱离父容器裁剪）；
   * - `inline` —— 在当前容器内绝对定位（**横屏旋转场景必须用这个**）。
   */
  mode = 'modal',
}: {
  value: string;
  options: DropdownOption[];
  onChange: (key: string) => void;
  placeholder?: string;
  width?: number;
  mode?: 'modal' | 'inline';
}) {
  const { colors, fontScale } = useTheme();
  const [open, setOpen] = useState(false);
  /** 按钮在窗口中的位置（`modal` 模式用） */
  const [anchor, setAnchor] = useState({ x: 0, y: 0, w: 0, h: 0 });
  /**
   * ⚠️ **ref 类型** —— RN 0.88 的 `View` 是函数组件，
   *    `useRef<View>(null)` 拿到的是组件类型而非实例 ⇒ 用 `ComponentRef` 取实例类型。
   */
  const btnRef = useRef<React.ComponentRef<typeof View>>(null);

  const current = options.find((o) => o.key === value);
  const active = !!current;

  const toggle = useCallback(() => {
    if (open) {
      setOpen(false);
      return;
    }
    if (mode === 'inline') {
      setOpen(true);
      return;
    }
    /**
     * ⚠️ **先量位置再展开** —— 测量是异步的，
     *    必须在拿到坐标后再展开，否则菜单会闪现在错误位置。
     *
     * ⚠️ **双端测量**（2026-11-14 实测）：
     *   - **Web（react-native-web 0.21）**：`View` 的 ref 是 **DOM 节点**，
     *     **没有** `measureInWindow` 方法 ⇒ 直接用 `getBoundingClientRect()`
     *     （视口坐标，与 `Modal` 的 fixed 定位一致 ✅）；
     *   - **原生（iOS / Android）**：ref 是 RN 实例 ⇒ 用 `measureInWindow()`。
     */
    const node = btnRef.current as unknown as {
      measureInWindow?: (cb: (x: number, y: number, w: number, h: number) => void) => void;
      getBoundingClientRect?: () => {
        left: number;
        top: number;
        width: number;
        height: number;
      };
    } | null;

    const apply = (x: number, y: number, w: number, h: number) => {
      setAnchor({ x, y, w, h });
      setOpen(true);
    };

    if (!node) {
      setOpen(true);
      return;
    }
    if (typeof node.getBoundingClientRect === 'function') {
      const r = node.getBoundingClientRect();
      apply(r.left, r.top, r.width, r.height);
      return;
    }
    if (typeof node.measureInWindow === 'function') {
      node.measureInWindow(apply);
      return;
    }
    setOpen(true);
  }, [open, mode]);

  const close = useCallback(() => setOpen(false), []);
  const pick = useCallback(
    (k: string) => {
      setOpen(false);
      onChange(k);
    },
    [onChange],
  );

  /** 菜单宽度（不小于按钮宽度） */
  const menuW = Math.max(width + 10, 108);

  /* ---------- 菜单内容（两种模式共用） ---------- */
  const menu = (
    <View
      style={[
        st.menu,
        {
          backgroundColor: colors.card,
          borderColor: colors.cardBorder,
          boxShadow: elevatedShadowCss(colors.isDark),
        },
      ]}
    >
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            onPress={() => pick(o.key)}
            style={({ pressed }) => [
              st.item,
              { backgroundColor: pressed ? colors.tint : 'transparent' },
            ]}
          >
            <Text
              style={{
                color: on ? colors.ac : colors.t1,
                fontSize: 13 * fontScale,
                fontWeight: on ? '600' : '400',
              }}
            >
              {o.label}
            </Text>
            {on ? <Text style={{ color: colors.ac, fontSize: 12 * fontScale }}>✓</Text> : null}
          </Pressable>
        );
      })}
    </View>
  );

  const button = (
    <View ref={btnRef} collapsable={false}>
      <ScalePressable
        onPress={toggle}
        scale={0.94}
        duration={120}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={current?.label ?? placeholder}
        style={[
          st.btn,
          {
            width,
            backgroundColor: active ? colors.tint : 'transparent',
          },
        ]}
      >
        <Text
          numberOfLines={1}
          style={{
            color: active ? colors.ac : '#888888',
            fontSize: 12.5 * fontScale,
            fontWeight: active ? '600' : '400',
          }}
        >
          {current?.label ?? placeholder}
        </Text>
        {/* 展开箭头 */}
        <Text
          style={{
            color: active ? colors.ac : '#888888',
            fontSize: 8 * fontScale,
            marginLeft: 2,
            lineHeight: 12,
          }}
        >
          {open ? '▲' : '▼'}
        </Text>
      </ScalePressable>
    </View>
  );

  /* ---------- `inline` 模式（横屏旋转场景） ---------- */
  if (mode === 'inline') {
    return (
      /**
       * ⚠️ **外层必须有 `position: 'relative'`** ——
       *    否则菜单的 `position:absolute` 会相对更外层的祖先定位 ⇒ 位置全错。
       */
      <View style={{ position: 'relative' }}>
        {button}
        {open ? (
          <>
            {/* 点空白处收起 */}
            <Pressable style={StyleSheet.absoluteFill} onPress={close} />
            <View
              pointerEvents="box-none"
              style={{
                position: 'absolute',
                top: '100%',
                right: 0,
                width: menuW,
                zIndex: 999,
              }}
            >
              {menu}
            </View>
          </>
        ) : null}
      </View>
    );
  }

  /* ---------- `modal` 模式（默认） ---------- */
  return (
    <>
      {button}
      {/**
       * ⚠️ **`Modal` 承载下拉** —— 周期栏在 `ScrollView` 内，
       *    绝对定位的下拉会被父容器裁剪（Web 端 `overflow:hidden`）。
       */}
      <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close}>
          {/* 遮罩层：点空白处收起 */}
          <View style={StyleSheet.absoluteFill} />
          {/* 菜单：贴在按钮正下方 */}
          <View
            pointerEvents="box-none"
            style={{
              position: 'absolute',
              top: anchor.y + anchor.h + 4,
              left: Math.max(8, anchor.x + anchor.w - menuW),
              width: menuW,
            }}
          >
            {menu}
          </View>

          {/* ⭐ 2026-11-15：Toast 渲染在 Modal 内部、且是**最后一个子节点** ——
              1) Android Dialog / iOS presented VC 是独立窗口 ⇒ Modal 外的 Toast 会被遮住；
              2) RN 里后渲染的兄弟节点在上层 ⇒ 放最后才能盖住遮罩和菜单。 */}
          <ToastHost modal />
        </Pressable>
      </Modal>
    </>
  );
}

const st = StyleSheet.create({
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    overflow: 'hidden',
  },
  menu: {
    borderRadius: 10,
    borderWidth: 1,
    overflow: 'hidden',
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
});
