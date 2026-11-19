/**
 * 审计冻结开关 —— **已停用**（2026-11-12 联调阶段）。
 *
 * ## 为什么停用
 *
 * 审计模式（`?audit=1`）的作用是「冻结随机跳动 + 禁止接入后端数据」，
 * 让 RN 与静态原型做 1:1 文本比对。
 *
 * ⚠️ 但当前处于**前后端联调**阶段 ⇒ `isAuditMode()` 会让
 *    **所有 `useRemote*` Hook 直接 return、不发任何请求**，
 *    页面显示的还是静态假数据 ⇒ **完全无法联调**。
 *
 * ⇒ 停用：`isAuditMode()` 恒为 `false`，所有请求照常发出。
 */
export let auditFrozen = false;

/** 读取当前冻结状态 */
export function isAuditFrozen(): boolean {
  return auditFrozen;
}

/**
 * 是否处于「原型 1:1 比对」模式 —— **恒为 false**（联调阶段）。
 */
export function isAuditMode(): boolean {
  return false;
}

/** 设置冻结状态（保留接口，运行时无效） */
export function setAuditFrozen(v: boolean): void {
  void v;
  auditFrozen = false;
}
