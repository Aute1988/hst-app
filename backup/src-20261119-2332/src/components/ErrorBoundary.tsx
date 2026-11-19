/**
 * 全局错误边界 —— 防止**单个页面渲染异常导致整个 APP 闪退**
 *
 * ## 为什么必须有
 *
 * 用户反馈（2026-11-12）：
 * > 「APP 端点击指数，跳进去指数页面然后回就自动跳回去了，多点几次就闪退。」
 *
 * 根因之一：后端 `GET /market/indices/{code}/constituents` 对**美股指数**
 * （`gb_$ixic` / `gb_$inx`）返回的是**指数行情**而不是成分股，
 * 缺 `c`（涨跌幅）与 `w`（权重）字段 ⇒ 页面里 `c.w.toFixed(2)` 抛
 * `TypeError: Cannot read properties of undefined (reading 'toFixed')`。
 *
 * ⚠️ **没有错误边界时，渲染期抛错的后果（安卓 Release 包）**：
 *   1. React 卸载**整棵**组件树 ⇒ 页面变白屏；
 *   2. 该异常被 RN 的 `ReactNativeErrorUtils` 当作**致命异常**上报
 *      ⇒ **直接杀掉进程 ⇒「闪退」**；
 *   3. 导航栈（`native-stack`）的 JS 状态与原生栈**不同步**
 *      ⇒ 之后再按返回键会出现「自动又跳回去 / 连跳」的怪异行为。
 *
 * ⇒ 有这个边界后：
 *   - 异常被**就地捕获**，只替换出错的那一块 UI，**APP 不再闪退**；
 *   - 导航栈状态保持一致 ⇒ 不再出现「自动跳回去」。
 *
 * ## 设计
 *
 * - 包裹在 `RootNavigator` **外层** ⇒ 任何页面的渲染异常都被兜住；
 * - 出错时展示一个**可返回**的兜底页（带「重试」按钮），而不是白屏；
 * - `resetKeys` 变化时自动清空错误状态 ⇒ 路由参数变化后能自动恢复。
 */
import React from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScalePressable } from './press';

interface Props {
  children: React.ReactNode;
  /** 变化时自动重置错误状态（通常传当前路由 key） */
  resetKeys?: unknown[];
  /** 当前路由名，仅用于日志定位 */
  routeName?: string;
}

interface State {
  error: Error | null;
}

/**
 * 提取错误信息（RN 的 error 对象上常带 componentStack）。
 */
function errorText(e: Error | null): string {
  if (!e) return '';
  const stack = (e as Error & { componentStack?: string }).componentStack;
  return stack ? `${e.message}\n\n${stack}` : e.message;
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error(
      `[ErrorBoundary]${this.props.routeName ? ` (${this.props.routeName})` : ''}`,
      error,
    );
  }

  componentDidUpdate(prev: Props) {
    const prevKeys = prev.resetKeys ?? [];
    const nextKeys = this.props.resetKeys ?? [];
    if (
      this.state.error &&
      prevKeys.length === nextKeys.length &&
      prevKeys.some((k, i) => k !== nextKeys[i])
    ) {
      // 路由参数变化 ⇒ 清空错误，允许重新渲染
      this.setState({ error: null });
    }
  }

  private reset = () => {
    this.setState({ error: null });
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return <Fallback error={error} onReset={this.reset} />;
  }
}

/** 兜底 UI —— 只替换出错区域，APP 其余部分（导航栏 / 底部栏）仍可用 */
function Fallback({ error, onReset }: { error: Error; onReset: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[st.root, { paddingTop: insets.top }]}>
      <ScrollView contentContainerStyle={st.body}>
        <Text style={st.title}>页面加载失败</Text>
        <Text style={st.desc}>该页面的数据格式异常，已为你拦截，避免 APP 闪退。</Text>
        <ScalePressable onPress={onReset} scale={0.97} duration={120} style={st.btn}>
          <Text style={st.btnText}>重试</Text>
        </ScalePressable>
        {/** 折叠展示错误详情，便于排查 */}
        <Text style={st.detail}>{errorText(error)}</Text>
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF' },
  body: { padding: 24, paddingTop: 48 },
  title: { fontSize: 17, fontWeight: '600', color: '#1B1F2A', marginBottom: 8 },
  desc: { fontSize: 13, color: '#677085', lineHeight: 20, marginBottom: 20 },
  btn: {
    height: 44,
    borderRadius: 22,
    backgroundColor: '#2D73C7',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  btnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  detail: { fontSize: 11, color: '#98A1B2', lineHeight: 16 },
});
