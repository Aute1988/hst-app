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
 * ⭐ **2026-11-15 用户修正** ——
 *
 * > 「已认缴状态，其实应该叫认缴状态。认缴状态有好几个，接口有。」
 *
 * ⇒ ① Tab 名 **`已认缴状态` → `认缴状态`**（原名不准确 ——
 *   该分段里同时装着「还没认缴」的记录，叫「已认缴状态」是错的）；
 * ⇒ ② 「认缴」本身是**多阶段**的（待认缴 → 认缴中 → 已认缴 → 逾期未认缴），
 *   后端字段**全都给了** ⇒ 前端不再压成二元的「待认缴 / 已认缴」，
 *   统一走 `Flow3Info.payState` / `Flow3Info.payText`。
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
 * 配售另有 **`fundState`**（`0` 未冻结 / `1` 已冻结待扣款 / `2` 已扣款）
 * ⇒ 可区分「认缴中」这一中间态。
 *
 * ## 三态归并
 *
 * ```text
 * ① 申购状态 —— 已提交认购，等中签 / 审核
 *    新股: pending（+ cancelled 终态不进此态）
 *    配售: 0
 *    按钮: 「查询中签」（新股） / 「待审核·不可撤销」（配售）
 *
 * ② 认缴状态 —— 中签后的**缴款阶段**（多阶段细分）
 *    新股: won(待认缴) → paid(已认缴) ；forfeit(逾期未认缴)
 *    配售: 1(待认缴 / fundState=1 认缴中) → 3(已认缴待转持仓)
 *    认缴细分: 待认缴 / 认缴中 / 已认缴 / 逾期未认缴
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
  /**
   * ⭐ **认缴细分状态**（2026-11-15 用户需求：「认缴状态有好几个，接口有」）。
   *
   * - `'none'`    —— 还没到认缴环节（申购中 / 未中签 / 已撤销）
   * - `'unpaid'`  —— **待认缴**（中签了，但还没缴款）
   * - `'paying'`  —— **认缴中**（已冻结资金 / 扣款处理中）
   * - `'paid'`    —— **已认缴**（缴款完成）
   * - `'forfeit'` —— **逾期未认缴**（错过了缴款截止）
   */
  payState: PayState;
  /** 认缴细分文案（`payState === 'none'` 时为空串） */
  payText: string;
}

/**
 * ⭐ **认缴细分状态**（2026-11-15 用户需求）。
 *
 * 「认缴状态有好几个，接口有」⇒ 后端 `status` / `fundState` / `stage` /
 * `canPay` / `payEndAt` 共同决定 ⇒ 前端归一成这 5 档。
 */
export type PayState = 'none' | 'unpaid' | 'paying' | 'paid' | 'forfeit';

/** 认缴细分 → 文案 */
const PAY_TEXT: Record<PayState, string> = {
  none: '',
  unpaid: '待认缴',
  paying: '认缴中',
  paid: '已认缴',
  forfeit: '逾期未认缴',
};

/**
 * ⭐ **「认购」→「申购」文案归一**（2026-11-15 用户需求）。
 *
 * > 「所有的认购文案都改成申购」
 *
 * ⚠️ **后端文案不改**（我们不动后端代码）⇒ 后端返回的
 *   `statusName`（如「已认购待审核」）、`status`（新股列表的「可认购」）、
 *   `stats` 键名（`可认购`）里都带「认购」⇒ 前端**展示时统一替换**。
 *
 * ⇒ 只改**用户可见文案**，内部枚举值（`'可认购'` 等）保持不变，
 *   否则会与后端返回值对不上。
 */
export function toSubWord(text: string): string {
  return text.replace(/认购/g, '申购');
}

/** 三态的 Tab 文案 */
export const FLOW3_TABS: readonly Flow3Info['tabLabel'][] = ['申购状态', '认缴状态', '完成状态'];

/* ------------------------------------------------------------------ *
 * 新股（IPO）
 * ------------------------------------------------------------------ */

/** 新股 `status`（字符串枚举，9 个）→ 三态 */
const IPO_FLOW_MAP: Record<string, Flow3Info> = {
  /** 已认购待审核 */
  pending: { flow: 'subscribe', text: '申购待审核', tone: 'w', tabLabel: '申购状态', canCancel: true, canPay: false, payState: 'none', payText: '' },
  /** 已中签待认缴 */
  won: { flow: 'paid', text: '已中签待认缴', tone: 'w', tabLabel: '认缴状态', canCancel: false, canPay: true, payState: 'unpaid', payText: '待认缴' },
  /** 未中签 */
  lost: { flow: 'subscribe', text: '未中签', tone: 'no', tabLabel: '申购状态', canCancel: false, canPay: false, payState: 'none', payText: '' },
  /** 认购无效 */
  rejected: { flow: 'subscribe', text: '申购无效', tone: 'no', tabLabel: '申购状态', canCancel: false, canPay: false, payState: 'none', payText: '' },
  /**
   * ⭐ **2026-11-15** —— `forfeit`（逾期未认缴）**归入「认缴状态」**
   * （它本身就是认缴环节的失败结果，不再塞进「申购状态」）。
   */
  forfeit: { flow: 'paid', text: '逾期未认缴', tone: 'no', tabLabel: '认缴状态', canCancel: false, canPay: false, payState: 'forfeit', payText: '逾期未认缴' },
  /** 已认缴待上市 */
  paid: { flow: 'paid', text: '已认缴待上市', tone: 'ok', tabLabel: '认缴状态', canCancel: false, canPay: false, payState: 'paid', payText: '已认缴' },
  /** 已上市（终态） */
  listed: { flow: 'done', text: '已上市', tone: 'ok', tabLabel: '完成状态', canCancel: false, canPay: false, payState: 'paid', payText: '已认缴' },
  /** 已撤销（终态） */
  cancelled: { flow: 'subscribe', text: '已撤销', tone: 'no', tabLabel: '申购状态', canCancel: false, canPay: false, payState: 'none', payText: '' },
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
    payState: 'none' as PayState,
    payText: '',
  };
  /**
   * ⚠️ 后端 `canPay` 是权威（按 `pay_end_time` 判定是否还能缴款），
   *   且 `status='won'` 但**已过截止时间**时后端仍会返回 `won`。
   * ⇒ `canPay=true` 时**必须**归入「认缴状态」（中签待缴款）。
   */
  if (canPay) {
    return {
      ...base,
      flow: 'paid',
      tone: 'w',
      canPay: true,
      payState: 'unpaid',
      payText: PAY_TEXT.unpaid,
      text: toSubWord(statusName ?? '已中签待认缴'),
    };
  }
  return { ...base, text: toSubWord(statusName ?? base.text) };
}

/* ------------------------------------------------------------------ *
 * 配售（Strategic Placement）
 * ------------------------------------------------------------------ */

/** 配售 `status`（数字枚举 0~5）→ 三态 */
const PLACE_FLOW_NUM_MAP: Record<number, Flow3Info> = {
  /** 申购待审核 */
  0: { flow: 'subscribe', text: '申购待审核', tone: 'w', tabLabel: '申购状态', canCancel: true, canPay: false, payState: 'none', payText: '' },
  /** 已中签待认缴 */
  1: { flow: 'paid', text: '已中签待认缴', tone: 'w', tabLabel: '认缴状态', canCancel: false, canPay: true, payState: 'unpaid', payText: '待认缴' },
  /** 未中签 / 已驳回 */
  2: { flow: 'subscribe', text: '未中签', tone: 'no', tabLabel: '申购状态', canCancel: false, canPay: false, payState: 'none', payText: '' },
  /** 已认缴待转持仓 */
  3: { flow: 'paid', text: '已认缴待转持仓', tone: 'ok', tabLabel: '认缴状态', canCancel: false, canPay: false, payState: 'paid', payText: '已认缴' },
  /** 已转持仓（终态） */
  4: { flow: 'done', text: '已转持仓', tone: 'ok', tabLabel: '完成状态', canCancel: false, canPay: false, payState: 'paid', payText: '已认缴' },
  /** 已作废 */
  5: { flow: 'subscribe', text: '已作废', tone: 'no', tabLabel: '申购状态', canCancel: false, canPay: false, payState: 'none', payText: '' },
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
 * @param fundState  后端 `fundState`（`0` 未冻结 / `1` 已冻结待扣款 / `2` 已扣款）
 *                   ⇒ 用来区分「待认缴」与「**认缴中**」
 */
export function placementFlow3(
  status?: number | string,
  statusName?: string,
  canPay?: boolean,
  fundState?: number,
): Flow3Info {
  const base =
    typeof status === 'number'
      ? (PLACE_FLOW_NUM_MAP[status] ?? PLACE_FLOW_NUM_MAP[0])
      : (PLACE_FLOW_STR_MAP[String(status ?? '').toLowerCase()] ?? PLACE_FLOW_NUM_MAP[0]);
  /**
   * ⭐ **认缴细分**（2026-11-15 用户需求：「认缴状态有好几个，接口有」）
   *
   * 配售侧用 `fundState` 区分：
   *   - `status=1`（已中签待认缴）且 `fundState=1`（已冻结、待扣款）⇒ **认缴中**
   *   - `status=1` 且 `fundState=0` ⇒ **待认缴**
   *   - `status=3` / `4` ⇒ **已认缴**
   */
  let payState: PayState = base.payState;
  if (base.flow === 'paid') {
    if (status === 1 || status === 'won') {
      payState = fundState === 1 ? 'paying' : 'unpaid';
    }
  }
  if (canPay) {
    return {
      ...base,
      flow: 'paid',
      tone: 'w',
      canPay: true,
      payState: 'unpaid',
      payText: PAY_TEXT.unpaid,
      text: toSubWord(statusName ?? '已中签待认缴'),
    };
  }
  return {
    ...base,
    payState,
    payText: PAY_TEXT[payState],
    text: toSubWord(statusName ?? base.text),
  };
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
