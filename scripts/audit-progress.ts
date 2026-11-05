/**
 * 审计进度记录 —— 逐页 1:1 比对结果。
 *
 * 判定标准（全部为 0 才算通过）：
 *   缺 0 · 多 0 · 文本样式 0 · 文本位置 0 · 盒样式 0 · 盒数差 0
 *
 * 工具：`node scripts/audit-page.mjs <原型Fn名> <RN路由名> [主题]`
 */
export interface AuditRow {
  /** 原型函数名 */
  fn: string;
  /** RN 路由名 */
  route: string;
  /** 状态 */
  status: 'pass' | 'todo' | 'wip';
  /** 备注 */
  note?: string;
}

export const AUDIT_ROWS: AuditRow[] = [
  { fn: '新股IPO', route: 'Ipo', status: 'pass', note: '0 差异' },
  { fn: '大宗交易', route: 'BlockTrade', status: 'pass', note: '0 差异（PRNG 复刻 + .tbl 组件）' },
];
