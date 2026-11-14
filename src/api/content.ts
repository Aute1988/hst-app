/**
 * 资讯 / 活动 / 客服 / 配置
 */
import { get, post } from './client';
import type {
  ApiActivity,
  ApiBanner,
  ApiChatResult,
  ApiDoc,
  ApiEarnings,
  ApiEarningsPreview,
  ApiFaq,
  ApiFlash,
  ApiIpoList,
  ApiIpoMine,
  ApiLiveNews,
  ApiMarginRules,
  ApiMarginTargets,
  ApiNewsItem,
  ApiPlacement,
  ApiPlacementMine,
  ApiShortPool,
  ApiAppInfo,
} from './types';

/* ------------------------------------------------------------------ *
 * 7.1 ~ 7.3 新闻
 * ------------------------------------------------------------------ */

/**
 * 新闻列表（`GET /news/list`）。
 *
 * ⚠️ **2026-11-14 实测** —— 后端**只认 `channel` 这一个筛选参数**：
 *  - `cat` / `tag` / `type` / `category` / `channels` / `filter` 等
 *    实测**全部无效**（传什么都返回全量）。
 *  - `channel` 的值必须与后端**字面一致**（`要闻` / `财报站` / `美股` / `港股` / `新股`）。
 *  - `page` / `pageSize` **生效**（`page=2&pageSize=3` 返回第 4~6 条）；
 *    `limit` **无效**。
 */
export function fetchNewsList(
  query: { channel?: string; page?: number; pageSize?: number } = {},
): Promise<{ list: ApiNewsItem[]; total: number }> {
  return get<{ list: ApiNewsItem[]; total: number }>('/news/list', {
    query: { ...query },
  });
}

export async function fetchHeadlines(): Promise<ApiNewsItem[]> {
  const data = await get<{ list: ApiNewsItem[] }>('/news/headlines');
  return data?.list ?? [];
}

export async function fetchLiveNews(filter = '全部'): Promise<ApiLiveNews[]> {
  const data = await get<{ list: ApiLiveNews[] }>('/news/live', {
    query: { filter },
  });
  return data?.list ?? [];
}

/* ------------------------------------------------------------------ *
 * 7.4 快讯
 * ------------------------------------------------------------------ */

export async function fetchFlash(): Promise<ApiFlash[]> {
  const data = await get<{ list: ApiFlash[] }>('/news/flash');
  return data?.list ?? [];
}

/* ------------------------------------------------------------------ *
 * 7.5 / 7.6 财报
 * ------------------------------------------------------------------ */

export async function fetchEarningsCalendar(): Promise<ApiEarnings[]> {
  const data = await get<{ list: ApiEarnings[] }>('/news/earnings-calendar');
  return data?.list ?? [];
}

/**
 * 财报前瞻（`GET /news/earnings-preview`）。
 *
 * ⚠️ **后端接入（2026-11-12 实测）** —— 返回的是**单个对象**，不是数组：
 * ```json
 * { "code": "AAPL", "name": "苹果", "when": "11-12 盘后发布",
 *   "rev": 8.2, "profit": 11.4, "preview": "…", "logoText": "AAPL" }
 * ```
 * ⇒ 旧代码按数组处理，永远拿不到数据（`Array.isArray(data)` 为 false）。
 */
export async function fetchEarningsPreview(): Promise<ApiEarningsPreview | null> {
  const data = await get<ApiEarningsPreview>('/news/earnings-preview');
  return data && typeof data === 'object' && !Array.isArray(data) ? data : null;
}

/* ------------------------------------------------------------------ *
 * 7.7 新闻详情
 * ------------------------------------------------------------------ */

export function fetchNewsDetail(id: string): Promise<ApiNewsItem> {
  return get<ApiNewsItem>(`/news/${encodeURIComponent(id)}`);
}

/* ------------------------------------------------------------------ *
 * 7.8 活动
 * ------------------------------------------------------------------ */

export async function fetchActivities(): Promise<ApiActivity[]> {
  const data = await get<{ list: ApiActivity[] }>('/activities');
  return data?.list ?? [];
}

/**
 * 7.11 参与活动
 *
 * ⚠️ 实测：活动列表为空时返回 `40400 活动不存在或已结束`（正常业务约束，非缺陷）。
 */
export function joinActivity(id: string | number) {
  return post(`/activities/${encodeURIComponent(String(id))}/join`, {});
}

/* ------------------------------------------------------------------ *
 * 7.9 Banner
 * ------------------------------------------------------------------ */

/**
 * Banner 位置（文档 7.12 的三个取值，1111 已拆成三条独立条目）
 *
 * - `''` —— 全部（`7.12 Banner全部`）
 * - `'mine'` —— 我的页（`7.12 Banner我的页`）
 * - `'home'` —— 首页（`7.12 Banner首页`）
 *
 * ⚠️ 1111 实测：`position=''` 返回 8 条，`'home'` / `'mine'` 各 4 条。
 */
export type BannerPosition = '' | 'mine' | 'home';

/**
 * 拉取运营 Banner。
 *
 * ⚠️ 1111 实测：后端已有数据（`''` → 8 条）⇒ 前端静态兜底只在请求失败时生效。
 */
export async function fetchBanners(
  position: BannerPosition = '',
): Promise<ApiBanner[]> {
  const data = await get<{ list: ApiBanner[] }>('/content/banners', {
    query: { position },
  });
  return data?.list ?? [];
}

/* ------------------------------------------------------------------ *
 * 7.10 ~ 7.12 客服
 * ------------------------------------------------------------------ */

/**
 * 7.8 客服问答
 *
 * ⚠️ **参数名是 `question`，不是 `message`**（v2.1 实测确认）：
 *   - 传 `question` → `matched: true`，能匹配到 FAQ；
 *   - 传 `message`  → `matched: false`，后端收不到问题内容。
 */
export function chat(question: string): Promise<ApiChatResult> {
  return post<ApiChatResult>('/support/chat', { question });
}

export async function fetchQuickQuestions(): Promise<string[]> {
  const data = await get<{ list: string[] }>('/support/quick-questions');
  return data?.list ?? [];
}

export async function fetchFaq(): Promise<ApiFaq[]> {
  const data = await get<{ list: ApiFaq[] }>('/support/faq');
  return data?.list ?? [];
}

/* ------------------------------------------------------------------ *
 * 8.1 / 8.2 费率与规则
 * ------------------------------------------------------------------ */

export function fetchFeeRates(): Promise<{
  note: string;
  list: {
    market: string;
    currency: string;
    items: { name: string; rate: number; min?: number; note?: string; unit?: string }[];
  }[];
}> {
  return get('/config/fee-rates');
}

export function fetchMarginRules(): Promise<ApiMarginRules> {
  return get<ApiMarginRules>('/config/margin-rules');
}

/* ------------------------------------------------------------------ *
 * 8.3 / 8.4 融资融券
 * ------------------------------------------------------------------ */

export function fetchMarginTargets(): Promise<ApiMarginTargets> {
  return get<ApiMarginTargets>('/config/margin-targets');
}

export function fetchShortPool(): Promise<ApiShortPool> {
  return get<ApiShortPool>('/config/short-pool');
}

/* ------------------------------------------------------------------ *
 * 8.5 ~ 8.8 战略性配售 / IPO
 * ------------------------------------------------------------------ */

export async function fetchPlacements(): Promise<ApiPlacement[]> {
  const data = await get<{ list: ApiPlacement[] }>('/config/placements');
  return data?.list ?? [];
}

/**
 * 认购配售（`POST /config/placements/{pcode}/subscribe`）。
 *
 * ⚠️ **v2.6 新增 `shares` 参数** —— 后端实测：
 *   - 不传 `shares` → 默认认购 `placeShares`（实测 90002 返回 `shares:200000`）
 *   - 传 `shares: 200000` → 按传入股数认购
 *   `subLimit > 1` 的标的**可以分多次认购**（实测第二次返回 `subCount:2`），
 *   ⇒ 前端需要把「认购数量」暴露给用户。
 */
export function subscribePlacement(code: string, shares?: number) {
  return post(`/config/placements/${encodeURIComponent(code)}/subscribe`, {
    ...(shares && shares > 0 ? { shares } : {}),
  });
}

export function unsubscribePlacement(code: string) {
  return post(`/config/placements/${encodeURIComponent(code)}/unsubscribe`);
}

/**
 * ⭐ **v2.6：我的配售申购**（`GET /config/placements/my`）
 *
 * @param status `all` / `pending` / `approved` / `rejected`
 */
export function fetchMyPlacements(
  status: 'all' | 'pending' | 'approved' | 'rejected' = 'all',
): Promise<ApiPlacementMine> {
  return get<ApiPlacementMine>('/config/placements/my', { query: { status } });
}

export function fetchIpoList(): Promise<ApiIpoList> {
  return get<ApiIpoList>('/ipo/list');
}

export function subscribeIpo(code: string, lots: number) {
  return post('/ipo/subscribe', { code, lots });
}

export function fetchMyIpo(): Promise<ApiIpoMine> {
  return get<ApiIpoMine>('/ipo/my');
}

/* ------------------------------------------------------------------ *
 * 8.9 协议文档
 * ------------------------------------------------------------------ */

export function fetchDoc(type: string): Promise<ApiDoc> {
  return get<ApiDoc>(`/config/docs/${encodeURIComponent(type)}`);
}

/* ------------------------------------------------------------------ *
 * 8.10 版本信息
 * ------------------------------------------------------------------ */

export function fetchAppInfo(): Promise<ApiAppInfo> {
  return get<ApiAppInfo>('/app/info');
}
