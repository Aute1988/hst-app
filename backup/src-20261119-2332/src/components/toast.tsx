/**
 * 轻量 Toast —— 对应原型 `.toast`
 *
 * 通过 Provider 提供 `showToast(msg)`，全局任意位置调用。
 *
 * ------------------------------------------------------------------ *
 * ⚠️ **2026-11-15 关键修复：Modal 遮挡问题**
 * ------------------------------------------------------------------ *
 *
 * ## 现象
 *
 * 买卖面板（`TradeScreen`）里的友好提示 —— 「非交易时间内，无法买入」
 * 「余额不足，无法买入」「无可用持仓，无法卖出」等 —— **完全看不见**。
 *
 * ## 根因
 *
 * React Native 的 `<Modal>` 在原生层是**独立的窗口**：
 * - Android：`ReactModalHostView` 创建 `ComponentDialog`（独立 `Window`）
 * - iOS：`RCTModalHostView` 创建独立的 `UIViewController` 并 `present`
 *
 * 而 Toast 用的是普通 `<View>`，挂在 Activity 的 React 视图树里
 * ⇒ **窗口层级低于 Modal 的 Dialog / presented VC ⇒ Toast 被完全遮住**。
 *
 * ## 方案
 *
 * ⭐ **React Context 会穿透 `<Modal>`** —— RN 的 Modal 仍在同一棵 React 树中，
 *    只是原生层换了窗口，Context 不会断。
 *
 * ⇒ 把 Toast 的**可视层**拆成可复用的 `<ToastHost />`：
 *   1. `ToastProvider` 持有 `msg` / `opacity` 状态，通过 Context 下发；
 *   2. 全局渲染一个 `<ToastHost />`（没有 Modal 打开时由它显示）；
 *   3. **每个 `<Modal>` 内部再渲染一个 `<ToastHost modal />`** ——
 *      它挂在 Dialog 的视图树里 ⇒ 层级天然在弹窗之上。
 *
 * ⇒ 同一句提示**只会显示一次**：
 *    - 有 Modal 打开 ⇒ 由**最顶层** Modal 的 host 显示（栈顶独占，避免嵌套重影）；
 *    - 无 Modal 打开 ⇒ 由全局 host 显示。
 *
 * ## 使用
 *
 * ```tsx
 * // 页面里（不变）
 * const { showToast } = useToast();
 * showToast('余额不足，无法买入');
 *
 * // Modal 组件内部 —— 在 <Modal> 的子节点里加一行
 * <Modal ...>
 *   <View style={{ flex: 1 }}>
 *     <ToastHost modal />
 *     ...
 *   </View>
 * </Modal>
 * ```
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { Text, StyleSheet, Animated, View } from 'react-native';

/* ------------------------------------------------------------------ *
 * 模块级 store —— 记录「当前最顶层的 Modal ToastHost」
 * ------------------------------------------------------------------ */

/**
 * 已挂载的 Modal host 栈。
 * - `null` ⇒ 当前没有 Modal host（全局 host 显示）
 * - `number` ⇒ 栈顶 host 的序号（只有它显示）
 *
 * ⚠️ 用 **class** 封装 —— ESLint 的 `react-hooks/globals` / `react-hooks/immutability`
 *    规则禁止在组件/hook 里直接修改模块级的 `let` 或对象属性，
 *    但允许调用模块级对象的**方法**（方法内部的修改不在渲染期）。
 */
class ModalHostRegistry {
  /** 栈顶 host 的序号；`null` ⇒ 没有 Modal host */
  private topId: number | null = null;
  /** 自增序号 */
  private nextId = 1;
  /** 订阅者 */
  private subs = new Set<() => void>();

  /** 注册一个 Modal host ⇒ 返回它的 id */
  register(): number {
    const id = this.nextId++;
    this.topId = id;
    this.emit();
    return id;
  }

  /** 注销（只有当自己仍是栈顶时才清空，否则会清掉更上层的 host） */
  unregister(id: number): void {
    if (this.topId === id) this.topId = null;
    this.emit();
  }

  /** 当前栈顶 id（`useSyncExternalStore` 需要稳定引用） */
  getTopId(): number | null {
    return this.topId;
  }

  subscribe = (fn: () => void): (() => void) => {
    this.subs.add(fn);
    return () => {
      this.subs.delete(fn);
    };
  };

  private emit(): void {
    this.subs.forEach((fn) => fn());
  }
}

const hostRegistry = new ModalHostRegistry();

/* ------------------------------------------------------------------ *
 * Context
 * ------------------------------------------------------------------ */

interface ToastState {
  msg: string | null;
  opacity: Animated.Value;
}

interface ToastCtx {
  showToast: (msg: string, duration?: number) => void;
  /** 内部使用：让 Modal 内的 host 读到同一份状态 */
  state: ToastState;
}

const Ctx = createContext<ToastCtx>({
  showToast: () => {},
  state: { msg: null, opacity: new Animated.Value(0) },
});

export function useToast() {
  return useContext(Ctx);
}

/* ------------------------------------------------------------------ *
 * Provider
 * ------------------------------------------------------------------ */

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null);
  // Animated.Value 用惰性 state 初始化，避免在渲染期访问 ref
  const [opacity] = useState(() => new Animated.Value(0));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback(
    (text: string, duration = 1800) => {
      setMsg(text);
      if (timer.current) clearTimeout(timer.current);
      opacity.setValue(0);
      Animated.timing(opacity, {
        toValue: 1,
        duration: 160,
        useNativeDriver: true,
      }).start();
      timer.current = setTimeout(() => {
        Animated.timing(opacity, {
          toValue: 0,
          duration: 200,
          useNativeDriver: true,
        }).start(() => setMsg(null));
      }, duration);
    },
    [opacity],
  );

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const state = useMemo<ToastState>(() => ({ msg, opacity }), [msg, opacity]);

  const value = useMemo<ToastCtx>(() => ({ showToast, state }), [showToast, state]);

  return (
    <Ctx.Provider value={value}>
      {children}
      {/* 全局兜底 host —— 没有 Modal 打开时由它显示 */}
      <ToastHost />
    </Ctx.Provider>
  );
}

/* ------------------------------------------------------------------ *
 * 可视层 —— 可放在任意位置（含 `<Modal>` 内部）
 * ------------------------------------------------------------------ */

/**
 * Toast 可视层。
 *
 * @param modal 标记这是「Modal 内」的 host。
 *   - `true`  ⇒ 层级在弹窗之上；只有**最顶层**的 Modal host 会显示。
 *   - `false` ⇒ 全局 host；当存在 Modal host 时自动隐藏（避免重影）。
 */
export function ToastHost({ modal = false }: { modal?: boolean }) {
  const { state } = useContext(Ctx);

  /**
   * ⚠️ `useLayoutEffect` 而不是 `useEffect` ——
   *    要在**绘制之前**完成栈顶更新，
   *    否则 Modal 刚打开的一瞬间全局 Toast 已经画出来了 ⇒ 会看到重影。
   *
   * ⚠️ 服务端渲染（web 预渲染）时 `useLayoutEffect` 会告警 ⇒ 降级为 `useEffect`。
   */
  const useIsoLayoutEffect =
    typeof window === 'undefined' ? useEffect : useLayoutEffect;

  const [myId, setMyId] = useState<number | null>(null);

  useIsoLayoutEffect(() => {
    if (!modal) return;
    const id = hostRegistry.register();
    setMyId(id);
    return () => {
      hostRegistry.unregister(id);
    };
  }, [modal]);

  const topId = useSyncExternalStore(
    hostRegistry.subscribe,
    () => hostRegistry.getTopId(),
    () => hostRegistry.getTopId(),
  );

  /**
   * 显示规则：
   * - Modal host：只有自己是栈顶时才显示
   * - 全局 host：没有任何 Modal host 时才显示
   */
  const shouldHide = modal ? topId !== myId : topId !== null;

  if (!state.msg || shouldHide) return null;

  return (
    <View style={s.wrap} pointerEvents="none">
      {/* 原型 `.toast { transform: translate(-50%,-50%); transition:.2s }` */}
      <Animated.View
        style={[
          s.box,
          {
            opacity: state.opacity,
            transform: [
              {
                scale: state.opacity.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.92, 1],
                }),
              },
            ],
          },
        ]}
      >
        <Text style={s.text}>{state.msg}</Text>
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '45%',
    alignItems: 'center',
  },
  box: {
    maxWidth: '80%',
    backgroundColor: 'rgba(0,0,0,0.78)',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 8,
  },
  text: { color: '#FFFFFF', fontSize: 15, textAlign: 'center' },
});
