/**
 * 自选切换 —— **本地即时 + 后端同步**
 *
 * ## 为什么需要它
 *
 * 原先所有页面直接调 store 的 `toggleWatch(code)`（纯本地），
 * ⇒ **加自选不会写库**，换设备 / 重装后自选丢失。
 *
 * 本 Hook 保持「本地立即响应」的交互手感，同时把结果同步给后端：
 * - `POST   /user/watchlist`         —— 加自选
 * - `DELETE /user/watchlist/{code}`  —— 移出自选
 *
 * ## 失败处理
 *
 * 后端失败 ⇒ **回滚本地状态**并提示，避免「界面显示已加、后端没有」的不一致。
 *
 * ⚠️ **审计模式**（`?audit=1`）跳过远端，避免污染静态基线。
 */
import { useCallback } from 'react';
import { useAppStore } from '../store/useAppStore';
import { findQuote } from '../data/quotes';
import { isAuditMode } from '../utils/audit';
import * as api from '../api';
import type { MarketKey } from '../types/market';

/** 推断代码所属市场（用于后端代码格式转换） */
function marketOf(code: string): MarketKey | undefined {
  return findQuote(code)?.mkt;
}

/**
 * 自选切换。
 *
 * @returns `true` = 现在是「已自选」，`false` = 已移出
 */
export function useWatchToggle(): (code: string) => Promise<boolean> {
  const toggleWatch = useAppStore((s) => s.toggleWatch);

  return useCallback(
    async (code: string): Promise<boolean> => {
      /** 本地先翻转（保证交互即时），返回值 = 翻转后的状态 */
      const nowWatched = toggleWatch(code);

      if (isAuditMode()) return nowWatched;

      const mkt = marketOf(code);
      try {
        if (nowWatched) {
          await api.user.addWatch(code, mkt);
        } else {
          await api.user.removeWatch(code, mkt);
        }
      } catch {
        /** ⚠️ 后端失败 ⇒ 回滚本地，保证两端一致 */
        toggleWatch(code);
        return !nowWatched;
      }
      return nowWatched;
    },
    [toggleWatch],
  );
}
