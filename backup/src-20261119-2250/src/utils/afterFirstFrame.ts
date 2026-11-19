/**
 * ⭐ **首帧之后** —— 把「非首屏必需」的请求推迟到界面稳定后再发。
 *
 * ## 为什么需要（2026-11-16）
 *
 * App 启动时 `RootNavigator` 会**同时**触发一批请求：
 *
 * ```
 * BackendUniverseGate → GET /market/quotes（全量 200 条）
 * LiveQuotesGate      → GET /market/quotes（3 个市场并发）
 * SocketGate          → Socket 端口探测（最多 2.5s）
 * SessionGate         → AsyncStorage 读 token + GET /user/profile + GET /account/status
 * RootNavigator       → GET /user/messages（角标）
 * ```
 *
 * ⇒ 首屏要等**所有**这些都发出去，网络差的机型上会明显卡住。
 *
 * ## 原则
 *
 * **首屏要看到的** ⇒ 立即发（行情、指数、会话）。
 * **首屏看不到的** ⇒ 推迟（角标、非当前 Tab 的订单/费用）。
 *
 * ⚠️ 推迟**不是丢弃** —— 只是延后几百毫秒，用户几乎无感。
 */

/** 是否已经过了首帧 */
let firstFrameDone = false;

/**
 * 在首帧渲染完成 + 短暂静置后调用回调。
 *
 * @param fn    要执行的回调
 * @param delay 额外延迟（毫秒），默认 250ms
 * @returns 取消函数
 */
export function afterFirstFrame(fn: () => void, delay = 250): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let raf = 0;

  const schedule = () => {
    if (firstFrameDone) {
      timer = setTimeout(fn, delay);
      return;
    }
    /** 等首帧真正提交给渲染管线 */
    raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(() => {
        firstFrameDone = true;
        timer = setTimeout(fn, delay);
      });
    });
  };

  schedule();

  return () => {
    if (timer) clearTimeout(timer);
    if (raf) cancelAnimationFrame(raf);
  };
}

/**
 * 标记首帧已过（由 `App` 在挂载后调用）。
 *
 * ⚠️ 单独调用也能让后续的 `afterFirstFrame` **立即**执行（不再等 rAF）。
 */
export function markFirstFrameDone(): void {
  firstFrameDone = true;
}
