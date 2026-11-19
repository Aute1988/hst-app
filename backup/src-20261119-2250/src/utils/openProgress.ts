/**
 * 开户进度 —— 用户需求 2 / 4
 *
 * 「我的」页的「开户进度」不能只显示「未开户 / 已完成」，
 * 而要显示**当前所处的阶段**（下一步该做什么），并支持点击
 * **直接跳到开户流程的对应步骤**继续填写。
 *
 * 步骤定义与 `OPEN_STEPS`（`src/store/useAppStore.ts`）一致：
 *   0 实名认证 → 1 银行卡绑定 → 2 风险测评 → 3 完成
 */
import type { AccountState } from '../store/useAppStore';

/** 开户进度阶段 */
export interface OpenProgress {
  /** 当前步骤索引（0-3） */
  step: number;
  /** 进度条上的标签，如「银行卡绑定」 */
  label: string;
  /** 右侧状态文案，如「未开户 / 进行中 / 已完成」 */
  status: string;
  /** 下一步该做什么（用于跳转提示） */
  nextLabel: string;
  /** 是否已完成开户 */
  done: boolean;
}

/** 各步骤对应的「进度标签」 */
const STEP_LABEL = ['实名认证', '银行卡绑定', '风险测评', '开户完成'];

/** 各步骤对应的「下一步动作」 */
const NEXT_LABEL = [
  '去实名认证',
  '去绑定银行卡',
  '去做风险测评',
  '进入交易大厅',
];

/**
 * 根据账户状态推导开户进度。
 *
 * @param account 账户状态
 */
export function openProgress(account: AccountState): OpenProgress {
  const step = Math.min(Math.max(account.openStep ?? 0, 0), 3);
  const done = !!account.opened;

  if (done) {
    return {
      step: 3,
      label: '开户完成',
      status: '已完成',
      nextLabel: '进入交易大厅',
      done: true,
    };
  }

  /**
   * ⚠️ **2026-11-14** —— 实名**审核中 / 已驳回** ⇒ 单独文案。
   *
   * 后端 `open_step` 在审核通过前一直是 `0`（只有 `SmrzAuditService::recalcStep()`
   * 通过后才推进）⇒ 不能用 `step` 判断用户是否已实名。
   *
   * - 审核中：显示「实名审核中」，**不提供提交入口**（后端会返 `40302`）。
   * - 已驳回：显示「实名未通过」，允许重新提交。
   */
  if (account.auditStatus === 'pending') {
    return {
      step: 0,
      label: '实名审核中',
      status: '审核中',
      nextLabel: '等待审核通过',
      done: false,
    };
  }
  if (account.auditStatus === 'rejected') {
    return {
      step: 0,
      label: '实名认证',
      status: '未通过',
      nextLabel: '重新提交实名认证',
      done: false,
    };
  }

  return {
    step,
    label: STEP_LABEL[step],
    status: '未开户',
    nextLabel: NEXT_LABEL[step],
    done: false,
  };
}
