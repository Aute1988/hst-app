/**
 * 自选切换 —— **纯本地存储**（2026-11-16 后端确认）
 *
 * ## 为什么不再调后端
 *
 * 后端 2026-11-16 明确回复：
 *
 * > 「自选不需要接口，直接在本地存储」
 *
 * 且实测后端自选接口本身就有问题：
 *
 * | 接口 | 实测结果 |
 * |---|---|
 * | `POST /user/watchlist` | 404 |
 * | `DELETE /user/watchlist/{code}` | **空响应体**（前端解析失败） |
 * | `PUT /user/watchlist` | 排序同步不可靠 |
 *
 * ⇒ 走接口只会带来「加了自选但同步失败 / 删除报错」的坏体验。
 *
 * ## 现在怎么做
 *
 * - 自选列表存在 **Zustand + AsyncStorage**（`hst.app` → `watchlist`）
 * - 加 / 删 / 置顶全部**本地即时生效**，**零网络请求**
 * - 卸载重装前一直保留（除非用户手动清理应用数据）
 *
 * ⚠️ **审计模式**（`?audit=1`）行为不变（本来就不发请求）。
 */
import { useCallback } from 'react';
import { useAppStore } from '../store/useAppStore';

/**
 * 自选切换。
 *
 * @returns `true` = 现在是「已自选」，`false` = 已移出
 */
export function useWatchToggle(): (code: string) => boolean {
  const toggleWatch = useAppStore((s) => s.toggleWatch);

  return useCallback(
    (code: string): boolean => {
      /** ⭐ 纯本地翻转（返回翻转后的状态） */
      return toggleWatch(code);
    },
    [toggleWatch],
  );
}
