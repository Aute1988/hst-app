/**
 * 资讯 / 活动 / 客服 / 配置
 */
import { get, post } from './client';
import { MARKET_API_BASE } from './config';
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
  ApiIpoMineStatus,
  ApiIpoMineItem,
  ApiLiveNews,
  ApiMarginRules,
  ApiMarginTargets,
  ApiNewsItem,
  ApiPlacement,
  ApiPlacementMine,
  ApiPlacementMineStatus,
  ApiShortPool,
  ApiTradeTime,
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

/**
 * 财报日历（`GET /news/earnings-calendar`）。
 *
 * ⚠️⚠️ **2026-11-29 改走自建行情后端** —— 老后端**两套环境都返回空数组**：
 * ```
 * GET https://api.hoor8.cn/news/earnings-calendar → {"code":0,"data":{"list":[]}}
 * GET https://api.oqmpgz.cn/news/earnings-calendar → 同样空
 * ```
 * ⚠️ **登录后（Bearer token）依然空** ⇒ 是后端本身没数据，
 *    不是权限 / 前端解析问题。
 *
 * ⇒ 现在走 `MARKET_API_BASE`（`data.vbkr.app`）的**自建实现**
 *    （Yahoo `v7/finance/quote` 批量爬 ⇒ 缓存 1 小时）。
 *
 * ⚠️⚠️ **2026-11-29** —— **支持按市场拉取**：
 *   - `market=US` ⇒ 美股财报（Yahoo 代码 `AAPL` ⇒ 前端代码 `AAPL`）
 *   - `market=HK` ⇒ 港股财报（Yahoo 代码 `0700.HK` ⇒ 前端代码 `00700`）
 *
 * ⚠️ **必须按当前 Tab 传 `market`** —— 否则港股 Tab 会显示**美股**财报（串台）。
 *
 * ⚠️ 口径不变：`{ dayOffset, date, name, code, slot, eps, rev }`
 *    - `code` 是**纯代码**（`AAPL` / `00700`）⇒ 详情页跳转会自动 `toBack()`
 *    - `date` 是该市场的本地日期（美股 = ET，港股 = HKT）
 *    - ⚠️ **`rev` 是「预估营收金额」（`11.46B`），不是增速 %**
 */
export async function fetchEarningsCalendar(
  market: 'US' | 'HK' = 'US',
): Promise<ApiEarnings[]> {
  const data = await get<{ list: ApiEarnings[] }>('/news/earnings-calendar', {
    base: MARKET_API_BASE,
    query: { market },
  });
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
 * 8.4.1 交易时段（`GET /config/trade-time`）
 * ------------------------------------------------------------------ */

/**
 * ⭐⭐ **2026-11-18** —— **交易时段配置**（`GET /config/trade-time`，无参）。
 *
 * ## 响应
 *
 * ```json
 * { "serverTime": 1763424000000, "timezone": "Asia/Shanghai",
 *   "settle": { "enable": true,
 *     "CN": { "pos": 1, "fund": 1 }, "HK": { "pos": 0, "fund": 2 },
 *     "US": { "pos": 0, "fund": 1 } },
 *   "markets": { "CN": { ... }, "HK": { ... }, "US": { ... } } }
 * ```
 *
 * ## 为什么需要
 *
 * 之前 `src/utils/marketSession.ts` 的时段是**前端写死**的
 * （A股 09:30-11:30 / 13:00-15:00、港股 09:30-12:00 / 13:00-16:00、美股 09:30-16:00）
 * + **前端自己维护节假日表**（2026/2027 硬编码）⇒
 * 调休 / 临时休市 / 假期调整都会算错，且跨年后必然失效。
 *
 * ⇒ 现在：**以��端为准**（后端给了 `startTs` / `endTs` 绝对时间戳
 *    + `isTradeDate` + `holidays`），前端只做兜底。
 */
export async function fetchTradeTime(): Promise<ApiTradeTime> {
  const data = await get<ApiTradeTime>('/config/trade-time');
  return {
    ...data,
    settle: data?.settle ?? {},
    markets: data?.markets ?? {},
  };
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

/**
 * ⚠️ **2026-11-15 起前端不再调用** —— 「认购不可撤销」。
 *
 * 实测：已中签 / 已认缴后调用返回 `42203 该申购已进入审核流程，无法撤销`；
 * 仅 `status=0`（申购待审核）时才能撤销成功。
 *
 * ⇒ 保留函数以便后端将来开放更灵活的撤销策略时直接复用；
 *   当前 UI **不暴露任何撤销入口**。
 */
export function unsubscribePlacement(code: string) {
  return post(`/config/placements/${encodeURIComponent(code)}/unsubscribe`);
}

/**
 * ⭐ **v2.6：我的配售申购**（`GET /config/placements/my`）
 *
 * ⚠️ **2026-11-15 实测** —— `status` 支持
 *   `all` / `pending` / `won` / `paid` / `position` / `rejected` / `void`
 *   （旧值 `approved` 仍兼容，但实测**恒返回空** ⇒ 前端不再用）。
 *
 * ⚠️ **未知 status 值会被后端忽略、返回全量**
 *   （实测 `?status=bogus` ⇒ 与 `all` 结果相同）⇒ 前端三态筛选**必须在前端做**。
 *
 * @param status 后端状态过滤值
 */
export function fetchMyPlacements(
  status: ApiPlacementMineStatus = 'all',
): Promise<ApiPlacementMine> {
  return get<ApiPlacementMine>('/config/placements/my', { query: { status } });
}

/**
 * ⭐ **新股列表**（`GET /ipo/list`）
 *
 * ⚠️⚠️⚠️ **2026-11-28 P0 —— 必须「不带 Authorization」**（后端缺陷绕行）
 *
 * ## 后端缺陷（两套都有，实测）
 *
 * `GET /ipo/list` **带 Authorization 头 ⇒ HTTP 500**（耗时 13~34 秒）：
 *
 * ```
 * SQLSTATE[42S22]: Column not found: 1054 Unknown column 'price' in 'field list'
 * SELECT `id`,`code`,`name`,`price`,`lot`,...
 *   FROM `part_ipo_order` WHERE `user_id` = 253 AND `code` IN (...)
 * ```
 *
 * 即：后端 `Service::ipoList()` 会**顺带查用户的新股认购记录**（`myIpo()`），
 * 而 `part_ipo_order` 表**没有 `price` 列** ⇒ 整条 SQL 报错 ⇒ 500。
 *
 * ⇒ **不带 token 时不查 `myIpo()` ⇒ 200 正常返回 8 条新股 + stats**（耗时 1.4s）。
 *
 * ## 为什么前端可以绕过
 *
 * 新股列表是**公共数据**（跟用户无关）⇒ 不带 token 也能拿到全部内容。
 * 用户自己的认购记录另有 `GET /ipo/my`（该接口**带 token 正常 200**）。
 *
 * ⇒ 本接口固定 `auth: false`。
 *
 * ⚠️ **后端修好后可以改回 `auth: true`**（`myIpo()` 的字段要加 `price`）。
 */
export function fetchIpoList(): Promise<ApiIpoList> {
  return get<ApiIpoList>('/ipo/list', { auth: false });
}

export function subscribeIpo(code: string, lots: number) {
  return post('/ipo/subscribe', { code, lots });
}

/**
 * ⭐ **v2.8** —— 我的新股（`GET /ipo/my`）
 *
 * ⚠️ **2026-11-14 实测** —— 支持 `status` 过滤（`all`/`pending`/`won`/
 *   `lost`/`paid`/`listed`/...）；不传时返回全部。
 */
export function fetchMyIpo(
  status: ApiIpoMineStatus = 'all',
): Promise<ApiIpoMine> {
  return get<ApiIpoMine>('/ipo/my', { query: { status } });
}

/**
 * ⭐ **v2.8** —— 撤销新股认购（`POST /ipo/cancel`）
 *
 * ⚠️ **入参 `id` 是数据库主键（`dbId`），不是业务 id `IPO2026...`**
 *   （后端 `IpoFlowService::cancel(int $uid, int $id)`）。
 *
 * ⚠️ **2026-11-14 实测缺陷** —— 后端 `part_ipo_order` 表**没有 `update_time` 字段**，
 *   但 `cancel()` 内部会 `save(['update_time' => ...])` ⇒ **必然抛
 *   `数据表字段不存在:[update_time]` ⇒ HTTP 500**。
 *   （已记录于 `docs/后端接口缺陷-v2.8新股撤销与认缴接口500-2026-11-14.md`）
 *
 * ⚠️ **2026-11-15 起前端不再调用** —— 用户需求「认购不可撤销」，
 *   UI 已移除「撤销认购」入口。
 *   保留函数以便后端修复 `update_time` 后（如需恢复可撤销）直接复用。
 */
export function cancelIpoSubscription(id: number) {
  return post<ApiIpoMineItem>('/ipo/cancel', { id });
}

/**
 * ⭐ **v2.8** —— 新股认缴（`POST /ipo/pay`）
 *
 * ⚠️ **入参 `id` 是数据库主键（`dbId`）**，同上。
 * ⚠️ **2026-11-14 实测缺陷** —— 同样因 `update_time` 字段缺失而 **HTTP 500**。
 */
export function payIpoSubscription(id: number) {
  return post<ApiIpoMineItem>('/ipo/pay', { id });
}

/**
 * ⭐ **v2.8** —— 配售认缴（`POST /config/placements/pay`）
 *
 * ⚠️ **2026-11-14 实测** —— 该接口**正常工作**（HTTP 200）：
 *   `status` `1`(已中签) → `3`(已认缴)，`stage` `2` → `3`，`fundState` `1` → `2`。
 * ⚠️ 入参 `id` 是 `part_placement_sub` 的主键（`GET /config/placements/my` 的 `id`）。
 */
export function payPlacement(id: number) {
  return post<ApiPlacementMine['list'][number]>('/config/placements/pay', { id });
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
