/**
 * 自选 / 频道 / 偏好 / 消息
 */
import { del, get, post, put } from './client';
import { toBack, toFront } from './codeAdapter';
import type {
  ApiChannels,
  ApiEarningsRemind,
  ApiEarningsRemindResult,
  ApiMessages,
  ApiPreferences,
  ApiQuoteSubResult,
  ApiWatchItem,
} from './types';

/* ------------------------------------------------------------------ *
 * 6.1 ~ 6.4 自选
 *
 * ⚠️ **2026-11-16 已停用** —— 后端明确：
 *
 * > 「自选不需要接口，直接在本地存储」
 *
 * 实测：`POST` 404 / `DELETE` 返回空响应体 / `PUT` 排序不可靠。
 *
 * ⇒ 前端自选全部走 **Zustand + AsyncStorage**（`hst.app` → `watchlist`），
 *    下面的接口**保留但不调用**（万一后端后续恢复，可直接复用）。
 * ------------------------------------------------------------------ */

/** @deprecated 自选改本地存储，不再调用后端 */
export async function fetchWatchlist(
  market?: 'CN' | 'HK' | 'US',
): Promise<ApiWatchItem[]> {
  const data = await get<{ list: ApiWatchItem[] }>('/user/watchlist', {
    query: { market },
  });
  return (data?.list ?? []).map((w) => ({ ...w, code: toFront(w.code) }));
}

/** @deprecated 自选改本地存储，不再调用后端 */
export function addWatch(code: string, market?: 'CN' | 'HK' | 'US') {
  return post('/user/watchlist', { code: toBack(code, market), market });
}

/** @deprecated 自选改本地存储，不再调用后端（实测返回空响应体） */
export function removeWatch(code: string, market?: 'CN' | 'HK' | 'US') {
  return del(`/user/watchlist/${encodeURIComponent(toBack(code, market))}`);
}

/** @deprecated 自选改本地存储，不再调用后端 */
export function reorderWatch(codes: string[], market?: 'CN' | 'HK' | 'US') {
  return put('/user/watchlist', {
    codes: codes.map((c) => toBack(c, market)),
    market,
  });
}

/* ------------------------------------------------------------------ *
 * 6.5 / 6.6 频道顺序
 * ------------------------------------------------------------------ */

export function fetchChannels(scope = 'news'): Promise<ApiChannels> {
  return get<ApiChannels>('/user/channels', { query: { scope } });
}

/**
 * 6.6 保存频道顺序
 *
 * ⚠️ **后端约束（2026-11-14 实测复核）**：`order` 必须是**默认频道集合的排列**，
 *   否则返 `40001 order 必须与默认频道集合一致（仅调整顺序）`。
 *   ⇒ 只能调顺序，**不能增删频道**。
 *
 * ⚠️ **后端默认集合是 `['要闻','财报站','美股','港股','新股']`**（2026-11-14 实测）。
 *   注意第二项是「**财报站**」（3 个字）而不是「财报」。
 *   ⇒ 实测：`PUT order = [...,'财报',...]` → `40001`；
 *           `PUT order = [...,'财报站',...]` → `code: 0` ✅
 *
 * ⚠️ **前后端同名 ⇒ 原样透传**（映射见 `ChannelManageScreen.tsx`）。
 */
export function updateChannels(scope: string, order: string[]) {
  return put<ApiChannels>('/user/channels', { scope, order });
}

/* ------------------------------------------------------------------ *
 * 6.7 / 6.8 偏好设置
 * ------------------------------------------------------------------ */

export function fetchPreferences(): Promise<ApiPreferences> {
  return get<ApiPreferences>('/user/preferences');
}

export function updatePreferences(payload: Partial<ApiPreferences>) {
  return put<ApiPreferences>('/user/preferences', payload);
}

/* ------------------------------------------------------------------ *
 * 6.9 ~ 6.11 消息
 * ------------------------------------------------------------------ */

export function fetchMessages(
  query: { cat?: string; page?: number; pageSize?: number } = {},
): Promise<ApiMessages> {
  return get<ApiMessages>('/user/messages', { query: { ...query } });
}

export function readAllMessages() {
  return post('/user/messages/read-all');
}

/**
 * 单条消息标记已读（`POST /user/messages/{mid}/read`）。
 *
 * ⚠️ **后端接入（2026-11-12 实测）** —— **`mid` 不是列表返回的 `id`！**
 *
 * 后端消息列表 `GET /user/messages` 返回的 `id` 形如 `M19700101039`
 * （`M` + 日期戳 + 3 位序号），但 `POST /user/messages/{mid}/read` 的
 * `{mid}` 路由参数只认**数字自增 id**（1~N）。
 *
 * 实测证据：
 *   - `POST /user/messages/M19700101039/read` → `40400 消息不存在`
 *   - `POST /user/messages/39/read`           → `code:0`
 *   - 21/21 条消息均满足 `mid = Number(id.slice(-3))`
 *
 * ⇒ 这里把列表 id 归一化成数字 mid 再请求。
 * ⚠️ 传完整 id 不会报错（被 catch 吞掉），只是**单条已读永远不生效**。
 */
export function readMessage(id: string) {
  const mid = messageIdToMid(id);
  return post(`/user/messages/${encodeURIComponent(mid)}/read`);
}

/**
 * 消息列表 id → 后端 `{mid}`（数字自增 id）。
 *
 * 规则：`M19700101039` → `39`（取尾部数字）。
 * ⚠️ 兼容已经是纯数字的 id（原样透传）。
 */
export function messageIdToMid(id: string): string {
  if (!id) return '';
  const digits = id.replace(/\D/g, '');
  if (!digits) return id;
  /* 尾部 3 位（后端 id 形态：M + 日期 + 3 位序号） */
  return digits.slice(-3).replace(/^0+(?=\d)/, '');
}

/* ------------------------------------------------------------------ *
 * 6.11 ~ 6.14 财报提醒
 * ------------------------------------------------------------------ */

/**
 * 财报提醒列表（`GET /user/earnings-remind`）。
 *
 * ⚠️ **后端接入（1111 新增）** —— 2026-11-11 实测：
 *   - 返回 `{ list: [...] }`（无分页，`total` 不返）；
 *   - `onlyOpen` 传 `'1'` 只返回 `enabled:true` 的；传空 / `'0'` / 不传都返回全部。
 */
export async function fetchEarningsReminders(
  onlyOpen?: boolean,
): Promise<ApiEarningsRemind[]> {
  const data = await get<{ list: ApiEarningsRemind[] }>('/user/earnings-remind', {
    query: { onlyOpen: onlyOpen ? '1' : '' },
  });
  return data?.list ?? [];
}

/**
 * 新增财报提醒（`POST /user/earnings-remind`）。
 *
 * ⚠️ **后端接入（1111 新增）** —— 2026-11-11 实测：
 *   - 参数 `{ code, dayDate, ahead }`，`dayDate` 传空串即可（后端按财报日自动填）；
 *   - 重复添加同一 `code` ⇒ `code:0` + `{ created:false, alreadyExist:true }`（**不报错**）；
 *   - 标的没有财报安排 ⇒ `40400 该标的暂无财报安排，无法设置提醒`。
 */
export function addEarningsReminder(
  code: string,
  dayDate = '',
  ahead = 30,
): Promise<ApiEarningsRemindResult> {
  return post<ApiEarningsRemindResult>('/user/earnings-remind', {
    code,
    dayDate,
    ahead,
  });
}

/**
 * 财报提醒开关（`PUT /user/earnings-remind/{rid}`）。
 *
 * ⚠️ `status` 传 `'1'` 开启、`'0'` 暂停（后端返 `enabled` 字段）。
 */
export function toggleEarningsReminder(
  rid: string,
  status: 0 | 1,
): Promise<ApiEarningsRemind> {
  return put<ApiEarningsRemind>(
    `/user/earnings-remind/${encodeURIComponent(rid)}`,
    { status: String(status) },
  );
}

/** 删除财报提醒（`DELETE /user/earnings-remind/{rid}`） */
export function deleteEarningsReminder(rid: string): Promise<null> {
  return del<null>(`/user/earnings-remind/${encodeURIComponent(rid)}`);
}

/* ------------------------------------------------------------------ *
 * 6.15 / 6.16 行情订阅
 * ------------------------------------------------------------------ */

/**
 * ⭐ **v2.6：行情订阅 / 退订**（`POST /user/sub`）
 *
 * 触发后端向 sina / tx 行情源注册推送（实测返回 `type:"sina"`）。
 *
 * ⚠️ **2026-11-12 实测**：`codes` 必须是**真正的 JSON 数组**，
 *   传字符串 `"[\"600519\"]"` 会被后端判为「code / codes 不能为空」。
 *
 * @param action `sub`（订阅） / `unsub`（退订）
 * @param codes 标的代码（前端纯码即可，后端会自动归一）
 */
export function subscribeQuotes(
  action: 'sub' | 'unsub',
  codes: string[],
): Promise<ApiQuoteSubResult> {
  return post<ApiQuoteSubResult>('/user/sub', {
    action,
    codes: codes.map((c) => toBack(c)),
  });
}
