/**
 * 缓存管理 —— 对应原型 `20261102.html` 设置页的「清除缓存」。
 *
 * ## 原型依据
 *
 * 原型 `20261102.html` L2250（设置页 `stRender()` 的第 4 张卡片）：
 * ```html
 * <div class="frow" onclick="stCache()"><div class="nm"><b>清除缓存</b></div>
 *   <div class="fr" id="cacheSz">${FS.cache0?'0 KB':'12.6 MB'}</div></div>
 * ```
 *
 * 原型 `20261102.html` L2253（清缓存实现）：
 * ```js
 * function stCache(){fill('cacheSz','清理中…');
 *   setTimeout(()=>{FS.cache0=1;fsave();fill('cacheSz','0 KB');toast('缓存已清除')},700)}
 * ```
 *
 * ⇒ 原型行为有 **3 个要点**，RN 侧必须全部对齐：
 *   1. **异步反馈**：点击后右侧文案立刻变成「清理中…」（原型有 700ms 延迟）；
 *   2. **状态持久化**：清完后把「已清空」标志 `FS.cache0` 写入存储（`fsave()`），
 *      重新进入设置页右侧仍显示「0 KB」（而不是又变回 12.6 MB）；
 *   3. **成功 toast 文案固定为「缓存已清除」**（不是「缓存已清除（12 项）」这类自定义文案）。
 *
 * 原型的清空动作本身是**模拟**的（只置 `FS.cache0` 标志，不真的删数据），
 * 但用户需求 5 明确要求「清除缓存现在没有任何效果，需要修改」，
 * 故 RN 侧实现**真实清理**：
 *   1. Web 端清空 Cache Storage（静态资源缓存）；
 *   2. 删除 AsyncStorage 中的**派生数据**（保留 `hst.theme` 主题偏好与
 *      `hst.app` 用户数据 —— 清缓存不应把用户踢下线 / 丢偏好）；
 *   3. **重置实时行情内存缓存**（`resetLivePrices()`）——
 *      价格回落到静态价并 `emit()` 通知所有订阅者刷新，即「清完刷新行情缓存」；
 *   4. 持久化「已清空」标志（对应原型 `FS.cache0`）。
 */
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { resetLivePrices } from '../hooks/useLiveQuotes';

/**
 * 「已清空」标志的存储键 —— 对应原型 `FS.cache0`（`fsave()` 写入 `hst_fs`）。
 *
 * ⚠️ 必须**保留**该键，否则清除后重新进入设置页右侧又会显示「12.6 MB」，
 *    与原型「清空后一直是 0 KB」的语义不符。
 */
export const CACHE_CLEARED_KEY = 'hst.cache';

/**
 * 保留键（清缓存不应影响这些）：
 * - `hst.theme` 主题偏好（`src/theme/ThemeContext.tsx` L17 `STORAGE_KEY`）
 * - `hst.app`   用户数据 / 自选 / 账户（`src/store/useAppStore.ts` L451 `name`）
 * - `hst.cache` 本文件写入的「已清空」标志
 */
const KEEP_KEYS = new Set(['hst.theme', 'hst.app', CACHE_CLEARED_KEY]);

/** 清除结果 */
export interface CacheClearResult {
  /** 被清除的条目数（Cache Storage + AsyncStorage + 行情内存缓存） */
  cleared: number;
  /** 被释放的字节数（AsyncStorage 侧可精确统计） */
  bytes: number;
}

/**
 * 清空实时行情内存缓存（价格回到静态价）。
 *
 * 原型依据：`20261102.html` 的行情缓存由 `tick()`（L2497 `setInterval(tick,1500)`）
 * 维护，清缓存后价格应回到静态价 → RN 对应 `src/hooks/useLiveQuotes.ts` L103
 * `resetLivePrices()`（内部 `emit()` 会通知所有页面重渲染）。
 *
 * ⚠️ 用**静态 import** 而不是 `require()`：`require` 在 Web（Metro web bundle）
 *    下并非总是可用，且静态 import 能让 tree-shaking / 类型检查正常工作。
 */
export function resetQuoteCache(): void {
  resetLivePrices();
}

/** 读取「缓存是否已清空」标志（对应原型 `FS.cache0`） */
export async function isCacheCleared(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(CACHE_CLEARED_KEY)) === '1';
  } catch {
    return false;
  }
}

/** 持久化「缓存已清空」标志（对应原型 `fsave()` 写 `FS.cache0`） */
export async function markCacheCleared(): Promise<void> {
  try {
    await AsyncStorage.setItem(CACHE_CLEARED_KEY, '1');
  } catch {
    /* 持久化失败不阻塞 UI */
  }
}

/**
 * 清除缓存。
 *
 * @returns 被清除的条目数与释放的字节数
 */
export async function clearCache(): Promise<CacheClearResult> {
  let cleared = 0;
  let bytes = 0;

  /* ---------- 1. Web：Cache Storage（静态资源缓存） ---------- */
  if (Platform.OS === 'web' && typeof caches !== 'undefined') {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
      cleared += keys.length;
    } catch {
      /* 忽略 */
    }
  }

  /* ---------- 2. AsyncStorage 派生数据（保留主题偏好与用户数据） ---------- */
  try {
    const all = await AsyncStorage.getAllKeys();
    const targets = all.filter((k) => !KEEP_KEYS.has(k));
    if (targets.length > 0) {
      // 先统计体积（值可能较大），再删除
      try {
        const pairs = await AsyncStorage.multiGet(targets);
        bytes += pairs.reduce((sum, [, v]) => sum + (v ? v.length : 0), 0);
      } catch {
        /* 统计失败不影响清理 */
      }
      await AsyncStorage.multiRemove(targets);
      cleared += targets.length;
    }
  } catch {
    /* 忽略 */
  }

  /* ---------- 3. 行情内存缓存（清完立即刷新回静态价） ---------- */
  try {
    resetQuoteCache();
    cleared += 1;
  } catch {
    /* 忽略 */
  }

  /* ---------- 4. 持久化「已清空」标志（对应原型 FS.cache0） ---------- */
  await markCacheCleared();

  return { cleared, bytes };
}
