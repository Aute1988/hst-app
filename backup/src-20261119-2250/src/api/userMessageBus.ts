/**
 * ⭐ **用户消息推送总线** —— Socket 推来的消息通知。
 *
 * ## 背景
 *
 * 后端 `Socket::sendToUser()` 推的 `actions` 是 `sendUserMessage`
 * （见服务端 `extend/part/queue/jobs/Common.php`）：
 *
 * ```json
 * { "actions": "sendUserMessage",
 *   "data": { "data": { ...真正的消息体... }, "type": "xxx" } }
 * ```
 *
 * ⇒ App 根节点收到后**广播**到这里的订阅者，
 *   消息中心（`src/screens/MessagesScreen.tsx`）据此刷新列表 / 未读数。
 *
 * ⚠️ 为什么用「全局事件」而不是直接改 store：
 *   - Socket 连接在 App 根部，消息页可能在栈里任意位置；
 *   - 消息中心需要**重新拉一次** `GET /user/messages`（后端才是权威），
 *     推送只作为「有新消息」的**信号**，不带权威数据。
 */

type Handler = (payload: unknown) => void;

const handlers = new Set<Handler>();

/** 广播一条用户消息推送 */
export function emitUserMessage(payload: unknown): void {
  handlers.forEach((h) => {
    try {
      h(payload);
    } catch {
      /* 忽略单个订阅者异常 */
    }
  });
}

/** 订阅用户消息推送，返回取消订阅函数 */
export function onUserMessage(h: Handler): () => void {
  handlers.add(h);
  return () => {
    handlers.delete(h);
  };
}
