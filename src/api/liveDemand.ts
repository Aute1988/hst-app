/**
 * ⭐⭐⭐ **2026-11-30** —— **按需推送：可见集登记器**。
 *
 * ## 问题（实测）
 *
 * App 原来**订阅整个市场**（实测 `ws sub: 20868 codes`）
 * ⇒ 服务端每 200ms 发一帧含 **~2441 项**的 JSON（**~500 KB/帧**）
 * ⇒ 手机每 200ms 要 parse 500 KB ⇒ **打开 App 超过 10 秒就卡死**。
 *
 * ## 修法：按需（只推「屏幕上真���显示」的标的）
 *
 * - 组件用 `useLiveQuote(code)` / `usePriceTick(code)` 取实时价
 *   ⇒ **自动登记**该 code 的需求；
 * - 组件卸载（页面切走 / 行滚出视口）⇒ **自动注销**；
 * - Socket **只订阅登记过的** code ⇒ 服务端只推这几十个。
 *
 * ## 为什么放在这里（而不是各页面自己管）
 *
 * `useLiveQuote` 是**全站唯一**的实时价入口
 * ⇒ 在这里登记 ⇒ **一处改动，全站生效**，且**不会漏**。
 */

/** code -> 引用计数（多个组件用同一个 code 时） */
const demands = new Map<string, number>();

/** 已发给服务端的订阅集合（后端格式） */
const sentSubs = new Set<string>();

/** 待发送的订阅变更（合并到一帧里发，避免频繁发包） */
let pendingSub: { add: string[]; remove: string[] } | null = null;
let flushTimer: ReturnType<typeof setTimeout> | null = null;

/** 登记需求的回调（由 `marketSocket.ts` 注入，避免循环依赖） */
type DemandSink = (add: string[], remove: string[]) => void;
let demandSink: DemandSink | null = null;

/** 注入订阅变更出口（`marketSocket.ts` 在模块加载时调用） */
export function setDemandSink(sink: DemandSink | null): void {
  demandSink = sink;
}

/** 当前需求总数（调试用） */
export function demandCount(): number {
  return demands.size;
}

/** 当前登记的全部 code（调试用） */
export function demandedCodes(): string[] {
  return [...demands.keys()];
}

/**
 * 登记一个标的的实时价需求。
 *
 * @param code 前端纯代码（`600519`）
 * @returns 注销函数（组件卸载时调用）
 */
export function demandLive(code: string): () => void {
  if (!code) return () => {};
  const n = demands.get(code) ?? 0;
  demands.set(code, n + 1);

  // 首次登记 ⇒ 立即排入订阅
  if (n === 0) {
    queueSub({ add: [code], remove: [] });
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;
    const cur = demands.get(code) ?? 0;
    if (cur <= 1) {
      demands.delete(code);
      queueSub({ add: [], remove: [code] });
    } else {
      demands.set(code, cur - 1);
    }
  };
}

/** 合并订阅变更（50ms 窗口 ⇒ 避免一次挂载风暴发几十个包） */
function queueSub(change: { add: string[]; remove: string[] }): void {
  if (!pendingSub) pendingSub = { add: [], remove: [] };
  pendingSub.add.push(...change.add);
  pendingSub.remove.push(...change.remove);

  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    const c = pendingSub;
    pendingSub = null;
    if (!c || (!c.add.length && !c.remove.length)) return;
    demandSink?.(c.add, c.remove);
  }, 50);
}

/**
 * ⭐ **全量清空需求**（例如退出登录 / 切环境 / App 退到后台）。
 */
export function clearDemands(): void {
  if (!demands.size) return;
  const codes = [...demands.keys()];
  demands.clear();
  demandSink?.([], codes);
}

/** 内部：把「待订阅集合」同步给 socket 模块 */
export function pendingSubCodes(): { sent: string[] } {
  return { sent: [...sentSubs] };
}

/** 内部：记录服务端已订阅的集合 */
export function markSent(codes: string[]): void {
  for (const c of codes) sentSubs.add(c);
}

/** 内部：移除已退订的 */
export function markUnsent(codes: string[]): void {
  for (const c of codes) sentSubs.delete(c);
}
