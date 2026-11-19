/**
 * ⭐⭐ **2026-11-18** —— **订单状态推送总线**。
 *
 * ## 为什么需要
 *
 * 涨停板买单提交后，**是否真的买入由后台审核决定**。
 * ⇒ 前端不能自己猜状态，必须在**后台审核有结果时**才知道。
 *
 * ## 推送只当「信号」，不带权威数据
 *
 * 与站内信同一套路（见 `src/api/userMessageBus.ts`）：
 *
 * - Socket 推 `actions = 'sendUserMessage'` ⇒ **触发重新拉取**；
 * - 订单列表仍以 `GET /trade/orders` 为准；
 * - 持仓列表仍以 `GET /fund/positions` 为准
 *   （⇒ 审核成交后该票才出现在持仓列表里）。
 *
 * ⇒ 推送格式变化 / 后端漏推都不会造成**数据错误**，最多是**状态更新慢一点**。
 */

/** 订单状态变化的处理器 */
type Handler = () => void;

const handlers = new Set<Handler>();

/** 广播「订单状态有变化」信号 */
export function emitOrderChanged(): void {
  handlers.forEach((h) => {
    try {
      h();
    } catch {
      /* 忽略单个订阅者异常 */
    }
  });
}

/** 订阅订单状态变化，返回取消订阅函数 */
export function onOrderChanged(h: Handler): () => void {
  handlers.add(h);
  return () => {
    handlers.delete(h);
  };
}
