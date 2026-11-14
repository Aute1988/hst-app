/**
 * ⭐ **v2.8 统一「三态」模型** —— 新股（IPO）与配售（Strategic Placement）**共用**。
 *
 * ## 用户需求（2026-11-15）
 *
 * > 「认购不可撤销。然后需要配合加页面和按钮，一个申购状态，一个已认缴状态，
 * >   一个完成状态。有三个状态。……新股和配售的逻辑一样。」
 *
 * ⇒ 新股与配售**业务语义完全一致**，只是后端字段名不同
 *   （新股 `listed` ↔ 配售 `position`），故前端抽一份**统一模型**，
 *   两个页面共用，避免两套逻辑漂移。
 *
 * ## 后端实测口径（2026-11-15，真实 HTTP 探测）
 *
 * ### 新股 `GET /ipo/my?status=`
 *
 * | status | 含义 | stage | canCancel | canPay |
 * |---|---|---|---|---|
 * | `pending`  | 已认购待审核 | 1 | `true` | `false` |
 * | `won`     | 已中签待认缴 | 2 | `false` | `true` |
 * | `lost`    | 未中签 | 2 | — | — |
 * | `rejected`| 认购无效 | 2 | — | — |
 * | `forfeit` | 逾期未认缴 | 2 | — | — |
 * | `paid`    | 已认缴待上市 | 3 | `false` | `false` |
 * | `listed`  | 已上市（**终态**） | 4 | — | — |
 * | `cancelled`| 已撤销（终态） | 1 | — | — |
 *
 * ### 配售 `GET /config/placements/my?status=`（`status` 是**数字**）
 *
 * | status | 含义 | stage | canCancel | canPay |
 * |---|---|---|---|---|
 * | `0` | 申购待审核 | 1 | `true` | `false` |
 * | `1` | 已中签待认缴 | 2 | `false` | `true` |
 * | `2` | 未中签 / 已驳回 | 2 | — | — |
 * | `3` | 已认缴待转持仓 | 3 | `false` | `false` |
 * | `4` | 已转持仓（**终态**） | 4 | — | — |
 * | `5` | 已作废 | — | — | — |
 *
 * ## 三态归并
 *
 * ```text
 * ① 申购状态 —— 已提交认购，等中签 / 审核
 *    新股: pending（+ cancelled 终态不进此态）
 *    配售: 0
 *    按钮: 「查询中签」（新股） / 「待审核·不可撤销」（配售）
 *
 * ② 已认缴状态 —— 中签后已完成缴款，等上市 / 转持仓
 *    新股: won(未缴) → paid（已缴）
 *    配售: 1(未缴) → 3（已缴）
 *    按钮: 「立即认缴」（未缴时）
 *
 * ③ 完成状态 —— 已上市 / 已转持仓（终态）
 *    新股: listed
 *    配售: 4
 *    按钮: 无（只读）
 * ```
 *
 * ## ⚠️ 关键业务规则：**认购不可撤销**
 *
 * 实测：
 * - `POST /ipo/cancel` —— **HTTP 500**（后端 `part_ipo_order` 缺 `update_time` 字段）
 * - `POST /config/placements/{code}/unsubscribe` —— 已中签/已认缴时返回
 *   `42203 该申购已进入审核流程，无法撤销`
 *
 * ⇒ **前端一律不提供「撤销认购」入口**（新股页已移除该按钮）。
 */

/* ------------------------------------------------------------------ *
 * 统一三态
 * ------------------------------------------------------------------ */

/** 三态 key */
export type Flow3 = 'subscribe' | 'paid' | 'done';

/** 三态展示信息 */
export interface Flow3Info {
  /** 三态 key */
  flow: Flow3;
  /** 状态徽标文案（**优先用后端 `statusName`**；此为前端兜底） */
  text: string;
  /** 徽标色调：`w`=进行中（橙）/ `ok`=成功（绿）/ `no`=失败/终态（红） */
  tone: 'w' | 'ok' | 'no';
  /** 三态在页面上的段名 */
  tabLabel: string;
  /**
   * ⭐ 是否**可撤销**。
   *
   * ⚠️ 用户需求：「认购不可撤销」⇒ 前端**不暴露撤销入口**，
   *   此字段仅用于内部判定，UI 层不渲染撤销按钮。
   */
  canCancel: boolean;
  /** 是否**可认缴**（= 中签未缴款） */
  canPay: boolean;
}

/** 三态的 Tab 文案 */
export const FLOW3_TABS: readonly Flow3Info['tabLabel'][] = ['申购状态', '已认缴状态', '完成状态'];

/* ------------------------------------------------------------------ *
 * 新股（IPO）
 * ------------------------------------------------------------------ */

/** 新股 `status`（字符串枚举，9 个）→ 三态 */
const IPO_FLOW_MAP: Record<string, Flow3Info> = {
  /** 已认购待审核 */
  pending: { flow: 'subscribe', text: '申购待审核', tone: 'w', tabLabel: '申购状态', canCancel: true, canPay: false },
  /** 已中签待认缴 */
  won: { flow: 'paid', text: '已中签待认缴', tone: 'w', tabLabel: '已认缴状态', canCancel: false, canPay: true },
  /** 未中签 */
  lost: { flow: 'subscribe', text: '未中签', tone: 'no', tabLabel: '申购状态', canCancel: false, canPay: false },
  /** 认购无效 */
  rejected: { flow: 'subscribe', text: '认购无效', tone: 'no', tabLabel: '申购状态', canCancel: false, canPay: false },
  /** 逾期未认缴 */
  forfeit: { flow: 'subscribe', text: '逾期未认缴', tone: 'no', tabLabel: '申购状态', canCancel: false, canPay: false },
  /** 已认缴待上市 */
  paid: { flow: 'paid', text: '已认缴待上市', tone: 'ok', tabLabel: '已认缴状态', canCancel: false, canPay: false },
  /** 已上市（终态） */
  listed: { flow: 'done', text: '已上市', tone: 'ok', tabLabel: '完成状态', canCancel: false, canPay: false },
  /** 已撤销（终态） */
  cancelled: { flow: 'subscribe', text: '已撤销', tone: 'no', tabLabel: '申购状态', canCancel: false, canPay: false },
};

/**
 * 新股记录 → 三态。
 *
 * @param status    后端 `status` 字符串（`pending`/`won`/…）
 * @param statusName 后端 `statusName`（**优先使用**，实测文案最准确）
 * @param canPay    后端 `canPay`（**权威**，按 `pay_end_time` 判定）
 */
export function ipoFlow3(
  status?: string,
  statusName?: string,
  canPay?: boolean,
): Flow3Info {
  const base = IPO_FLOW_MAP[status ?? ''] ?? {
    flow: 'subscribe' as Flow3,
    text: '申购中',
    tone: 'w' as const,
    tabLabel: '申购状态',
    canCancel: false,
    canPay: false,
  };
  /**
   * ⚠️ 后端 `canPay` 是权威（按 `pay_end_time` 判定是否还能缴款），
   *   且 `status='won'` 但**已过截止时间**时后端仍会返回 `won`。
   * ⇒ `canPay=true` 时**必须**归入「已认缴状态」（中签待缴款）。
   */
  if (canPay) {
    return { ...base, flow: 'paid', tone: 'w', canPay: true, text: statusName ?? '已中签待认缴' };
  }
  return { ...base, text: statusName ?? base.text };
}

/* ------------------------------------------------------------------ *
 * 配售（Strategic Placement）
 * ------------------------------------------------------------------ */

/** 配售 `status`（数字枚举 0~5）→ 三态 */
const PLACE_FLOW_NUM_MAP: Record<number, Flow3Info> = {
  /** 申购待审核 */
  0: { flow: 'subscribe', text: '申购待审核', tone: 'w', tabLabel: '申购状态', canCancel: true, canPay: false },
  /** 已中签待认缴 */
  1: { flow: 'paid', text: '已中签待认缴', tone: 'w', tabLabel: '已认缴状态', canCancel: false, canPay: true },
  /** 未中签 / 已驳回 */
  2: { flow: 'subscribe', text: '未中签', tone: 'no', tabLabel: '申购状态', canCancel: false, canPay: false },
  /** 已认缴待转持仓 */
  3: { flow: 'paid', text: '已认缴待转持仓', tone: 'ok', tabLabel: '已认缴状态', canCancel: false, canPay: false },
  /** 已转持仓（终态） */
  4: { flow: 'done', text: '已转持仓', tone: 'ok', tabLabel: '完成状态', canCancel: false, canPay: false },
  /** 已作废 */
  5: { flow: 'subscribe', text: '已作废', tone: 'no', tabLabel: '申购状态', canCancel: false, canPay: false },
};

/** 配售 `status`（字符串枚举，v2.8 文档口径）→ 三态 */
const PLACE_FLOW_STR_MAP: Record<string, Flow3Info> = {
  pending: PLACE_FLOW_NUM_MAP[0],
  won: PLACE_FLOW_NUM_MAP[1],
  rejected: PLACE_FLOW_NUM_MAP[2],
  paid: PLACE_FLOW_NUM_MAP[3],
  position: PLACE_FLOW_NUM_MAP[4],
  void: PLACE_FLOW_NUM_MAP[5],
};

/**
 * 配售记录 → 三态。
 *
 * @param status     后端 `status`（**数字** 0~5，实测；兼容字符串枚举）
 * @param statusName 后端 `statusName`（**优先使用**）
 * @param canPay     后端 `canPay`
 */
export function placementFlow3(
  status?: number | string,
  statusName?: string,
  canPay?: boolean,
): Flow3Info {
  const base =
    typeof status === 'number'
      ? (PLACE_FLOW_NUM_MAP[status] ?? PLACE_FLOW_NUM_MAP[0])
      : (PLACE_FLOW_STR_MAP[String(status ?? '').toLowerCase()] ?? PLACE_FLOW_NUM_MAP[0]);
  if (canPay) {
    return { ...base, flow: 'paid', tone: 'w', canPay: true, text: statusName ?? '已中签待认缴' };
  }
  return { ...base, text: statusName ?? base.text };
}

/* ------------------------------------------------------------------ *
 * 三态 Tab 过滤（两个页面共用）
 * ------------------------------------------------------------------ */

/**
 * 按三态过滤。
 *
 * ⚠️ **必须在前端过滤，不能依赖后端 `status` 查询参数** ——
 *   实测后端对**未知 status 值会忽略过滤、返回全量**
 *   （`?status=bogus` ⇒ 返回与 `all` 相同的结果），
 *   而前端 Tab 是「三态」而非后端的九态 ⇒ 只能前端筛。
 */
export function matchFlow3(flow: Flow3, tab: '全部' | Flow3): boolean {
  if (tab === '全部') return true;
  return flow === tab;
}
