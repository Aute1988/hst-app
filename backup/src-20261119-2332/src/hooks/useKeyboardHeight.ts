/**
 * 键盘高度 hook —— 解决「系统键盘把底部弹层盖住」的问题
 *
 * ## 为什么不用 `KeyboardAvoidingView`
 *
 * RN 的 `KeyboardAvoidingView` 在 **Android** 上行为不可靠：
 * - `behavior="padding"` 时它给自身加 `paddingBottom`，但本项目的弹层是
 *   `Modal` + `justifyContent:'flex-end'`（贴底），加了 padding 只会让弹层
 *   **整体上移**而不是「内容区避开键盘」；
 * - `behavior="height"` 依赖 `windowSoftInputMode=adjustResize`，
 *   配合 `Modal`（独立 window）常常拿不到正确的键盘高度；
 * - Android 15+（targetSdk 35/36）强制 edge-to-edge 后，`adjustResize`
 *   **不再真正 resize 窗口**（改为派发 insets），窗口高度完全不变。
 *
 * ⇒ 改为**直接监听键盘事件拿到真实高度**，再把弹层**内容区**
 *   `paddingBottom = keyboardHeight` 顶上去。
 *
 * ## 自适应：避免「双重避让」
 *
 * 有些场景下系统已经把窗口压缩了（老 Android 的 `adjustResize`、或
 * `Modal` 自身 `ADJUST_RESIZE`），此时再叠加键盘高度会**留白过多**。
 *
 * ⇒ 用 `Dimensions` 的窗口高度变化量来判定：
 *   - 窗口被压缩量 ≈ 键盘高度 → 系统已避让 ⇒ 返回 **0**（不重复避让）
 *   - 窗口未被压缩（edge-to-edge / Modal 独立 window）→ 返回**完整键盘高度**
 *
 * ## 用法
 *
 * ```tsx
 * const keyboardHeight = useKeyboardHeight();
 * <ScrollView contentContainerStyle={{ paddingBottom: keyboardHeight }}>…</ScrollView>
 * ```
 */
import { useEffect, useRef, useState } from 'react';
import { Dimensions, Keyboard, Platform } from 'react-native';

export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);
  /** 当前窗口高度（键盘弹出时若被系统压缩会变小） */
  const winHRef = useRef(Dimensions.get('window').height);
  /** 键盘未弹出时的基准窗口高度 */
  const baseHRef = useRef(Dimensions.get('window').height);

  /* 监听窗口尺寸变化（键盘弹出导致 resize 时会更新） */
  useEffect(() => {
    const sub = Dimensions.addEventListener('change', ({ window }: { window: { width: number; height: number } }) => {
      winHRef.current = window.height;
      /**
       * 基准高度 = 观察到的**最大**窗口高度
       * —— 键盘弹出时窗口若被压缩会变小，收起后恢复最大高度。
       * （旋转屏幕等场景同样适用）
       */
      if (window.height > baseHRef.current) baseHRef.current = window.height;
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    /**
     * iOS：`keyboardWillShow` 带动画曲线，早于 `keyboardDidShow` 触发，
     *       弹层可跟随动画平滑上移（体验更好）。
     * Android：`keyboardDidShow`（`will` 事件在新架构下时机不稳定）。
     */
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const onShow = (e: { endCoordinates?: { height?: number } }) => {
      const kb = e.endCoordinates?.height ?? 0;
      if (!(kb > 0)) {
        setHeight(0);
        return;
      }
      /**
       * 窗口被系统压缩的高度。
       * 若 ≥ 键盘高度的 50% ⇒ 系统已经帮忙避让过了 ⇒ 不再重复叠加。
       */
      const resized = baseHRef.current - winHRef.current;
      setHeight(resized >= kb * 0.5 ? 0 : kb);
    };

    const onHide = () => setHeight(0);

    const showSub = Keyboard.addListener(showEvent as never, onShow as never);
    const hideSub = Keyboard.addListener(hideEvent as never, onHide as never);

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  return height;
}
