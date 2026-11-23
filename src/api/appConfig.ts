/**
 * ⭐⭐ **2026-11-24** —— **站点配置缓存**（`GET /index/config`）。
 *
 * ## 为什么需要
 *
 * 客服链接（`kfserver`）之前**写死**在 `src/utils/customerService.ts` 里
 * ⇒ 换客服域名必须**重新打包 App**才能生效。
 *
 * ⇒ 现在改成**从后台取**：`GET /index/config` 的 `data.kfserver` 字段
 *    就是客服链接地址 ⇒ 后台改一下，App 下次启动自动生效（不用重新打包）。
 *
 * ## 后端实测（2026-11-24）
 *
 * ```
 * GET https://api.oqmpgz.cn/index/config
 * → { "code":0, "message":"success", "data":{
 *      "web_site":"华盛通",
 *      "logo_png":"https://api.oqmpgz.cn/storage/upload/17946239216084jpeg.jpeg",
 *      "web_page":"",
 *      "defLang":"zh-cn",
 *      "kf":"https://www.baidu.com",
 *      "connectWalletKey":"ced127b27c9d443ffcf7515c9be36a9b",
 *      "bistr":"USD",
 *      "bilv":"1",
 *      "app_title":"EXCHANGE",
 *      "linkId":"7f0000010fa3000000bb",
 *      "kfserver":"aaabbbccc"        ← ⭐ 客服链接
 *    }, "requestId":"..." }
 * ```
 *
 * ⚠️ **无需登录**（实测未带 token 也能拿到 `code:0`）。
 *
 * ## 设计（照抄 `tradeTimeCache.ts` 的模式）
 *
 * - 模块级单例缓存（不落盘 —— 每次启动重新拉，配置变更立即生效）；
 * - `subscribe` / `getVersion` 供 `useSyncExternalStore` 订阅
 *   ⇒ 拉回来后页面自动重渲染（客服页不用手动刷新）；
 * - 拉取失败**静默降级**（保留前端兜底链接）。
 */

import { get } from './client';

/* ------------------------------------------------------------------ *
 * 类型
 * ------------------------------------------------------------------ */

/**
 * `GET /index/config` 的 `data` 结构。
 *
 * ⚠️ **2026-11-24 实测** —— 后端返回的字段**全部是字符串**（没有数字 / 布尔），
 *   且**可能有空串**（如 `web_page: ""`）⇒ 一律按「可能为空」处理。
 */
export interface ApiIndexConfig {
  /** 站点名称（如「华盛通」） */
  web_site?: string;
  /** Logo 图片地址 */
  logo_png?: string;
  /** 站点外链（可能为空串） */
  web_page?: string;
  /** 默认语言（如 `zh-cn`） */
  defLang?: string;
  /** H5 客服链接（与 `kfserver` **不同字段**，别搞混） */
  kf?: string;
  /** 钱包连接密钥 */
  connectWalletKey?: string;
  /** 计价币种（如 `USD`） */
  bistr?: string;
  /** 余额显示级别 */
  bilv?: string;
  /** App 标题 */
  app_title?: string;
  /** Socket 推送 `linkId` */
  linkId?: string;
  /**
   * ⭐⭐ **客服链接地址**（本文件的核心用途）。
   *
   * ⚠️ 后端当前值是 `aaabbbccc`（**测试值，不是合法 URL**）
   *   ⇒ 前端必须做**合法性校验**，非法时回退到前端兜底链接。
   */
  kfserver?: string;
  [k: string]: unknown;
}

/* ------------------------------------------------------------------ *
 * 缓存
 * ------------------------------------------------------------------ */

/** 后端站点配置（`null` = 尚未拉取 / 拉取失败） */
let CONFIG: ApiIndexConfig | null = null;

/** 是否已拉取过（区分「没拉过」与「拉了但为空」） */
let fetched = false;

/**
 * ⚠️ **飞行中请求**（并发去重）。
 *
 * ## 为什么需要
 *
 * `fetchIndexConfig` 里的 `fetched` 检查发生在 **await 之后**才置位
 * ⇒ 两个并发调用（StrictMode 双 effect / 多处预热）会**同时**发出请求。
 *
 * 实测：启动时 `/index/config` 被请求了 **2 次**。
 *
 * ⇒ 这里用「飞行中 promise」去重 ⇒ 并发调用**复用同一个请求**。
 */
let inflight: Promise<ApiIndexConfig | null> | null = null;

/** 版本号（订阅者用） */
let version = 0;

/** 订阅者集合 */
const listeners = new Set<() => void>();

function emit() {
  version += 1;
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function getVersion() {
  return version;
}

/* ------------------------------------------------------------------ *
 * 拉取
 * ------------------------------------------------------------------ */

/**
 * 拉取站点配置（`GET /index/config`）。
 *
 * ⚠️ **失败静默降级** —— 返回 `null`，保留前端兜底值。
 *
 * @param force 强制绕过缓存（重新拉）
 */
export async function fetchIndexConfig(force = false): Promise<ApiIndexConfig | null> {
  if (!force && fetched) return CONFIG;
  /**
   * ⚠️ **并发去重** —— 飞行中的请求直接复用（避免重复发包）。
   *
   * ⚠️ `force=true` 时**不复用**（调用方明确要重新拉）。
   */
  if (!force && inflight) return inflight;

  const p = (async () => {
    try {
      const data = await get<ApiIndexConfig>('/index/config');
      CONFIG = data ?? null;
      fetched = true;
      emit();
      return CONFIG;
    } catch {
      /**
       * ⚠️ 失败**不**置 `fetched` ⇒ 下次调用还会再试
       *   （弱网启动时不应永久锁死兜底值）。
       */
      return null;
    } finally {
      inflight = null;
    }
  })();

  inflight = p;
  return p;
}

/** 写入站点配置（测试 / 预置用） */
export function applyIndexConfig(data: ApiIndexConfig | null): void {
  CONFIG = data;
  fetched = true;
  emit();
}

/** 取当前站点配置（`null` = 不可用） */
export function getIndexConfig(): ApiIndexConfig | null {
  return CONFIG;
}

/** 是否已拉取过站点配置 */
export function hasFetchedIndexConfig(): boolean {
  return fetched;
}

/**
 * ⭐⭐ **取客服链接**（`data.kfserver`）。
 *
 * ## ⭐⭐ **不兜底**（2026-11-24 用户明确要求）
 *
 * 前端**不再保留任何写死的客服链接** ⇒
 * - 后台给了**合法** `http(s)://` 地址 ⇒ 返回它；
 * - 没给 / 给的不是合法 URL / 接口挂了 ⇒ 返回 `null`，
 *   **由调用方显示错误提示**（而不是偷偷用旧地址顶上去）。
 *
 * ## 为什么还要做合法性校验
 *
 * 后端当前的 `kfserver` 是 `aaabbbccc` —— **不是合法 URL**。
 * ⇒ 直接拿去做 WebView `uri` 会白屏 / 报 `net::ERR_INVALID_URL`。
 *
 * ⇒ 这里**只接受** `http://` / `https://` 开头的合法地址。
 *
 * @returns 后端给的客服链接；不可用时为 `null`
 */
export function resolveCustomerServiceUrl(): string | null {
  const raw = (CONFIG?.kfserver ?? '').trim();
  if (!raw) return null;
  if (!/^https?:\/\//i.test(raw)) return null;
  return raw;
}

export { subscribe, getVersion };
