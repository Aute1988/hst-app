/**
 * ⚠️ **后端标的清单注册表**（2026-11-12 新增）。
 *
 * ## 为什么单独抽一个模块
 *
 * 全站有 **20+ 处**页面需要「后端真实有的标的清单」
 * （选股器 / 搜索建议 / 榜单 / 两融 / 大宗交易 / ADR / 盘前盘后 /
 *   交易大厅 / 行情列表 …）。
 *
 * 之前这些页面用静态 `ALL_STOCK_CODES`（`src/data/quotes.ts`）⇒
 * 会漏出**后端根本没有的标的**（`09992` 泡泡玛特 / `601899` 紫金矿业 /
 * `600900` 长江电力 / `TSLA` 特斯拉 / `AMD` 超威 …），
 * 且这些标的的价格是**静态假价**（后端没覆盖 ⇒ `applyRemoteQuotes` 不会改写）。
 *
 * ⇒ 抽出本模块作为「后端标的真源」，与 `src/data/quotes.ts`（静态兜底）
 *   **解耦**，避免 `quotes.ts ↔ remoteCache.ts` 循环依赖。
 *
 * ## 数据流
 *
 * ```
 * fetchQuotes() → applyRemoteQuotes(list) → registerBackendQuote(q)
 *                                              ├─ codes        （全部标的）
 *                                              ├─ indexCodes   （指数）
 *                                              └─ quotes       （按代码取行情）
 * ```
 */
import type { Quote } from '../types/market';

/** 后端返回过的标的代码 */
const codes = new Set<string>();
/** 后端返回过的**指数**代码 */
const indexCodes = new Set<string>();
/** 后端返回过的行情（按代码索引） */
const quotes = new Map<string, Quote>();

/** 后端行情是否已加载过 */
let loaded = false;

/** 版本号（每次变更递增，供 `useSyncExternalStore` 触发重渲染） */
let version = 0;
/** 订阅者集合 */
const listeners = new Set<() => void>();

function bump(): void {
  version += 1;
  listeners.forEach((l) => l());
}

/** 订阅后端清单变化 */
export function subscribeUniverse(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/** 当前版本号 */
export function getUniverseVersion(): number {
  return version;
}

/**
 * 登记后端返回过的标的代码。
 *
 * @param codes 前端纯代码列表
 * @param isIndex 是否为指数（指数单独统计，不进个股清单）
 */
export function registerBackendCodes(list: string[], isIndex = false): void {
  let changed = false;
  for (const c of list) {
    if (!c) continue;
    if (!codes.has(c)) {
      codes.add(c);
      changed = true;
    }
    if (isIndex && !indexCodes.has(c)) {
      indexCodes.add(c);
      changed = true;
    }
  }
  if (!loaded) {
    loaded = true;
    changed = true;
  }
  if (changed) bump();
}

/**
 * 登记一条后端行情（同时登记代码）。
 *
 * @param q 后端行情（前端纯代码）
 * @param isIndex 是否为指数（后端行情接口不返回 `idx` ⇒ 由调用方判定）
 */
export function registerBackendQuote(q: Quote, isIndex?: boolean): void {
  if (!q?.code) return;
  const idx = isIndex ?? !!q.idx;
  quotes.set(q.code, q);
  registerBackendCodes([q.code], idx);
}

/** 后端标的清单是否已加载 */
export function hasBackendCodes(): boolean {
  return loaded;
}

/**
 * 取后端返回过的标的代码。
 *
 * @param mkt 只取某市场；不传取全部
 * @param excludeIndex 是否排除指数（默认排除）
 */
export function getBackendCodes(
  mkt?: 'CN' | 'HK' | 'US',
  excludeIndex = true,
): string[] {
  const out: string[] = [];
  for (const c of codes) {
    if (excludeIndex && indexCodes.has(c)) continue;
    if (mkt) {
      /**
       * ⚠️ 优先用**后端行情里的 `mkt`**（权威），
       *    后端没有该标的时才退回静态表推断。
       */
      const bq = quotes.get(c);
      if (bq) {
        if (bq.mkt !== mkt) continue;
      } else {
        // 无后端行情明细 ⇒ 保守保留（后续按静态表判断）
      }
    }
    out.push(c);
  }
  return out;
}

/**
 * ⚠️ **后端个股清单**（不含指数）。
 *
 * 「个股列表」类页面（选股器 / 搜索建议 / 榜单 / 两融 / 大宗交易 …）
 * 的**唯一标的来源** ⇒ 页面上出现的每一个标的都**确实来自后端**。
 */
export function getBackendStockCodes(mkt?: 'CN' | 'HK' | 'US'): string[] {
  return getBackendCodes(mkt, true);
}

/** 取后端返回过的指数代码 */
export function getBackendIndexCodes(): string[] {
  return [...indexCodes];
}

/** 取后端某标的的行情 */
export function getBackendQuote(code: string): Quote | undefined {
  return quotes.get(code);
}

/** 取后端某标的的市场 */
export function getBackendMkt(code: string): 'CN' | 'HK' | 'US' | undefined {
  return quotes.get(code)?.mkt;
}

/** 清空（仅测试用） */
export function resetUniverse(): void {
  codes.clear();
  indexCodes.clear();
  quotes.clear();
  loaded = false;
  bump();
}
