/**
 * 审计冻结开关 —— 仅用于 1:1 原型比对时禁用「随机跳动」的行情。
 *
 * 背景：
 *   原型 `index.html` 的 `tick()` 每 1500ms 用 `Math.random()` 改写价格；
 *   RN 侧 `useLiveQuotes.tick()` 同样如此。
 *   两边随机源不同 → 同一时刻价格必然不同 → 文本比对 100% 失败。
 *
 *   因此审计期间必须把两边都冻结在**静态基准价**上，才能做有意义的比对。
 *
 * 触发方式（RN 侧）：
 *   URL 加 `?audit=1`，或 `window.__HST_AUDIT__ = true`。
 *   本模块在模块加载时读取一次 `location.search`，并在 Web 端挂载全局标记。
 */

/** 冻结标记键 */
const AUDIT_FLAG = '__HST_AUDIT__';

function readInitial(): boolean {
  try {
    if (typeof location !== 'undefined' && /[?&]audit=1/.test(location.search)) return true;
  } catch {
    /* 非 Web 环境 */
  }
  return false;
}

/** 是否处于审计冻结模式 */
export let auditFrozen = readInitial();

/** 读取当前冻结状态 */
export function isAuditFrozen(): boolean {
  return auditFrozen;
}

/**
 * 是否处于「原型 1:1 比对」模式。
 *
 * ⚠️ 比 `isAuditFrozen()` 更强 —— 除了冻结随机跳动，
 *    还要**禁止接入后端远程数据**。
 *
 * 原因：`src/api/remoteCache.ts` 会把后端行情**原地覆盖**静态行情表，
 *    而静态表本身比原型多（RN 有 mock 补充标的），
 *    再叠加远程数据后，行数 / 价格与原型完全对不上 ⇒ 审计结果失真。
 *
 * ⇒ 审计模式下所有 `useRemote*` Hook **不发起请求**。
 */
export function isAuditMode(): boolean {
  return auditFrozen;
}

/** 设置冻结状态（审计脚本在页面注入后调用） */
export function setAuditFrozen(v: boolean): void {
  auditFrozen = v;
  try {
    (globalThis as unknown as Record<string, unknown>)[AUDIT_FLAG] = v;
  } catch {
    /* 忽略 */
  }
}

/**
 * Web 端安装全局钩子 —— 让审计脚本能通过
 * `window.__hstSetAuditFreeze(true)` 动态冻结。
 */
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  (window as unknown as Record<string, unknown>).__hstSetAuditFreeze = setAuditFrozen;
  (window as unknown as Record<string, unknown>)[AUDIT_FLAG] = auditFrozen;
}
