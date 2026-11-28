/**
 * API 请求客户端
 *
 * - 自动注入 `Authorization: Bearer <token>`
 * - 统一解包 `{ code, message, data, requestId }`
 * - `code !== 0` → 抛 `ApiError`（带业务码，可按码分支）
 * - `40100` → **自动用 refreshToken 续期并重试一次**；续期失败才触发 `onUnauthorized`
 * - 超时 / 网络错误 → 抛 `ApiError`（`code = -1`）
 *
 * ⚠️ **不做全局 toast** —— 由调用方决定怎么提示（页面级文案差异很大）。
 */
import {
  API_BASE,
  API_TIMEOUT,
  AUTH_HEADER,
  CODE_OK,
  CODE_UNAUTHORIZED,
  type ApiEnvelope,
} from './config';
import { USE_LEGACY_FETCH } from './env';
import { xhrFetch } from './xhrFetch';
import { toUserMessage, toUserServerError } from './userMessage';

/** 业务异常 */
export class ApiError extends Error {
  /** 业务码（`-1` = 网络/超时） */
  readonly code: number;
  /** 链路追踪 ID */
  readonly requestId?: string;
  /** HTTP 状态码 */
  readonly status?: number;
  /**
   * ⚠️ **后端原始文案**（2026-11-16）。
   *
   * `message` 是**面向用户**的文案（已把「未登录 / token 失效」这类
   * 后端内部术语翻译成「请先登录」）⇒ 不能直接拿它去排查问题。
   * ⇒ 原始文案保留在这里，供日志 / 调试使用。
   */
  readonly rawMessage?: string;

  constructor(
    code: number,
    message: string,
    requestId?: string,
    status?: number,
    rawMessage?: string,
  ) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.requestId = requestId;
    this.status = status;
    this.rawMessage = rawMessage;
  }

  /** 是否「未登录 / token 失效」 */
  get isUnauthorized(): boolean {
    return this.code === CODE_UNAUTHORIZED;
  }
}

/* ------------------------------------------------------------------ *
 * Token 存取
 * ------------------------------------------------------------------ */

let accessToken: string | null = null;
/** ⚠️ **后端接入** —— 续期用的 refreshToken（`POST /auth/refresh`） */
let refreshToken: string | null = null;

/** 注入 token（登录成功后调用） */
export function setAccessToken(token: string | null): void {
  accessToken = token;
  /** 重新登录成功 ⇒ 允许再次触发「登录失效」回调 */
  if (token) unauthorizedNotified = false;
}

/** 读取当前 token */
export function getAccessToken(): string | null {
  return accessToken;
}

/**
 * ⚠️ **后端接入** —— 注入 refreshToken。
 *
 * 登录成功 / 续期成功后调用，供 `40100` 时自动续期。
 */
export function setRefreshToken(token: string | null): void {
  refreshToken = token;
}

/** 读取当前 refreshToken */
export function getRefreshToken(): string | null {
  return refreshToken;
}

/* ------------------------------------------------------------------ *
 * 未登录回调
 * ------------------------------------------------------------------ */

type UnauthorizedHandler = () => void;
let onUnauthorized: UnauthorizedHandler | null = null;
/** ⚠️ **并发保护** —— 是否已触发过「登录失效」回调（避免并发 401 重复触发） */
let unauthorizedNotified = false;

/** 注册「401 未登录」回调（App 启动时绑定，用于清 store + 弹登录层） */
export function setUnauthorizedHandler(fn: UnauthorizedHandler | null): void {
  onUnauthorized = fn;
}

/* ------------------------------------------------------------------ *
 * 请求
 * ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ *
 * ⚠️ **单地址直连**（2026-11-13 重构）
 *
 * ## 为什么删掉「探活 + 多地址回退」
 *
 * 原设计（2026-11-11）：
 *   - 首选 `API_BASE`；连接层失败（超时 / DNS / 拒绝）⇒ 换 `API_BASE_FALLBACK`；
 *   - 启动时先探活 `/app/info`（**超时只有 3s**）探出可用地址。
 *
 * 实际后果（**APK 上「注册/登录一直网络异常」的根因**）：
 *   1. 移动网络下 `GET /app/info` **偶发超过 3s** ⇒ 主地址被拉进 `failedBases`；
 *   2. 之后所有业务请求都回退到备用地址 `195.75.129.77` ——
 *      **那个地址本身是打错的废弃旧机，TCP 89 100% 不通**；
 *   3. ⇒ 请求必然超时失败 ⇒ 用户看到「网络异常，请稍后重试」，
 *      而**主地址其实一直是好的**（服务器 access log 里能查到 okhttp 的 200）。
 *
 * ⇒ 现在：**只有一个地址，直接用**。
 *   - 不探活 ⇒ 不会因为一次慢响应就拉黑主地址；
 *   - 不回退 ⇒ 失败时抛出的错误**指向真实原因**（超时 / DNS / 明文被拦），
 *     而不是被回退机制带进黑洞。
 *   - 业务错误码（`4xxxx` / `40100`）本来也不该触发回退，行为不变。
 * ------------------------------------------------------------------ */

/**
 * ⚠️ **实际使用的 fetch 实现**（2026-11-15）。
 *
 * RN 0.88 + New Architecture 的内置 fetch 在 **multipart/form-data** 上
 * 请求**发不出去**（后端 access log 里看不到 `POST /files/upload`）
 * ⇒ 客户端直接抛 `TypeError: Network request failed` ⇒ 用户看到「网络异常」。
 *
 * ⇒ 通过环境变量 `EXPO_PUBLIC_USE_LEGACY_FETCH=1` 回退到 **XHR 版 fetch**
 *    （走老网络栈，multipart 正常）。
 *
 * ⚠️ **Web 端永远用浏览器原生 fetch** —— 那里没有 RN 的网络栈问题，
 *    且浏览器 fetch 支持流式响应 / `headers.get()` 等完整 API。
 */
const IS_WEB = typeof document !== 'undefined';

const nativeFetch: typeof fetch =
  !IS_WEB && typeof fetch === 'function' ? fetch : (globalThis.fetch as typeof fetch);

function doFetch(url: string, init: RequestInit): Promise<Response> {
  if (
    USE_LEGACY_FETCH &&
    !IS_WEB &&
    typeof XMLHttpRequest !== 'undefined'
  ) {
    return xhrFetch(url, init as Parameters<typeof xhrFetch>[1]) as unknown as Promise<Response>;
  }
  return nativeFetch(url, init);
}

/**
 * ⚠️ **当前使用的地址** —— 单地址，直接返回 `API_BASE`。
 *
 * 保留这个函数是为了让 `request()` 的结构不变（便于将来真要加回退时只改这里）。
 */
function currentBase(): string {
  return API_BASE;
}

/**
 * ⚠️ **探活已移除**（2026-11-13）—— 现在**单地址直连**，不做任何前置探测。
 *
 * @deprecated 保留导出只为兼容旧调用点；**不再发起任何网络请求**。
 */
export async function probeActiveBase(_timeoutMs = 3000): Promise<string> {
  return API_BASE;
}

/**
 * ⚠️ **探活等待已移除**（2026-11-13）—— 直接返回可用地址，不再阻塞请求。
 *
 * @deprecated 保留导出只为兼容旧调用点；**立即 resolve**，不产生任何网络请求。
 */
export function ensureActiveBase(): Promise<string> {
  return Promise.resolve(API_BASE);
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  /** query 参数（`undefined` / `null` / `''` 会被剔除） */
  query?: Record<string, string | number | boolean | undefined | null>;
  /** JSON body */
  body?: unknown;
  /**
   * **multipart/form-data** body（文件上传）。
   *
   * ⚠️ 与 `body` 互斥；同时给出会报错。
   * ⚠️ 此时**不能**手动设 `Content-Type`（要留给浏览器带 boundary）。
   */
  form?: FormData;
  /** 是否需要鉴权（默认 true） */
  auth?: boolean;
  /** 超时（毫秒） */
  timeout?: number;
  /** 额外请求头 */
  headers?: Record<string, string>;
  /**
   * 🆕 **覆盖本次请求的基地址**（2026-11-27）。
   *
   * 用途：行情类请求走**自建行情后端**（`MARKET_API_BASE`），
   *   其它接口仍走老后端（`API_BASE`）。
   *
   * ⚠️ 不传 ⇒ 用默认 `API_BASE`（行为与之前完全一致）。
   */
  base?: string;
  /**
   * ⚠️ **内部** —— 是否已重试过（防止 401 无限续期）。
   *
   * 不对外暴露语义，调用方不需要传。
   */
  _retried?: boolean;
}

/** 构造 query string */
function buildQuery(
  q: RequestOptions['query'],
): string {
  if (!q) return '';
  const parts: string[] = [];
  for (const [k, v] of Object.entries(q)) {
    if (v === undefined || v === null || v === '') continue;
    parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  }
  return parts.length ? `?${parts.join('&')}` : '';
}

/**
 * ⚠️ **从后端 HTML 错误页里抽出可读信息**（2026-11-13）。
 *
 * ThinkPHP 未捕获异常 ⇒ 返回 HTML 页面（`系统发生错误` + 异常堆栈）。
 * 用户看到的应该是「业务原因」，而不是「响应解析失败」。
 *
 * 抽取顺序：
 *   ① `SQLSTATE[...]` ⇒ 数据库层原因（最有用，例：`Data too long for column 'update_time'`）；
 *   ② `[Exception\Class] message` ⇒ 异常类 + 消息；
 *   ③ `系统发生错误` 标题 ⇒ 兜底「服务暂时不可用」。
 *
 * @returns 可读错误文案；解析不出来时返回 `null`
 */
function extractServerError(html: string): string | null {
  if (!html) return null;
  const text = html.replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');

  /* ① SQL 错误 */
  const sql = /SQLSTATE\[[^\]]*\][^#]{0,220}/.exec(text);
  if (sql) {
    const msg = sql[0].trim();
    /* 截断到第一个 " at row" / " in " 之前，避免带表名噪音 */
    const short = msg.split(/\s+at row|\s+in \//)[0].trim();
    return `服务器内部错误（数据库）：${short.slice(0, 160)}`;
  }

  /* ② 异常类 + 消息 */
  const exc = /\[([\w\\]+(?:Exception|Error))\]\s*([^\[]{5,200})/.exec(text);
  if (exc) {
    return `服务器内部错误：${exc[2].trim().slice(0, 160)}`;
  }

  /**
   * ②-b ThinkPHP 的 `<h1>` 异常消息（2026-11-14）。
   *
   * 例：`数据表字段不存在:[update_time]`（`part_ipo_order` 缺 `update_time` 列）。
   * ⇒ 直接把消息抽出来给用户/日志，比「服务暂时不可用」有用得多。
   */
  const h1 = /<h1[^>]*>\s*([^<]{2,200}?)\s*<\/h1>/i.exec(html);
  if (h1) {
    return `服务器内部错误：${h1[1].trim().slice(0, 160)}`;
  }

  /* ③ 兜底 */
  if (/系统发生错误|<title>\s*error/i.test(html)) {
    return '服务暂时不可用，请稍后重试';
  }
  return null;
}

/**
 * 发起请求并解包 `data`。
 *
 * @throws {ApiError} 业务失败 / 网络失败 / 超时
 */
export async function request<T>(
  path: string,
  opts: RequestOptions = {},
): Promise<T> {
  const {
    method = 'GET',
    query,
    body,
    form,
    auth = true,
    timeout = API_TIMEOUT,
    headers: extra,
    base: baseOverride,
    _retried = false,
  } = opts;

  if (body !== undefined && form !== undefined) {
    throw new ApiError(-1, 'body 与 form 不能同时使用');
  }

  /**
   * ⚠️ **不再等探活**（2026-11-13）—— 单地址直连，无需任何前置探测。
   *
   * 旧逻辑会 `await ensureActiveBase()`，而探活只有 **3s 超时** ⇒
   * 移动网络下偶发超时就把主地址拉黑 ⇒ 全站请求回退到（打错的）备用地址
   * ⇒ 「注册/登录一直网络异常」。现在**直接发**。
   */

  /**
   * ⚠️ **本次请求使用的地址** —— 快照到局部变量。
   *
   * 🆕 2026-11-27：`baseOverride` 存在时用**自建行情后端**，
   *    否则用默认 `API_BASE`（老后端）⇒ 其它接口行为完全不变。
   */
  const base = baseOverride ?? currentBase();
  const url = `${base}${path}${buildQuery(query)}`;

  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...extra,
  };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  /**
   * ⚠️ multipart 的 `Content-Type` 必须由浏览器自动生成（带 boundary），
   *    手动设置会导致后端解析失败 ⇒ 此处**不设**。
   */
  if (auth && accessToken) headers[AUTH_HEADER] = `Bearer ${accessToken}`;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);

  let res: Response;
  try {
    res = await doFetch(url, {
      method,
      headers,
      body: form !== undefined ? form : body === undefined ? undefined : JSON.stringify(body),
      signal: ctrl.signal,
    });
  } catch (e) {
    clearTimeout(timer);
    /**
     * ⚠️ **不再做多地址回退**（2026-11-13）—— 只有一个地址。
     *
     * 旧逻辑：连接层失败 ⇒ 换 `API_BASE_FALLBACK` 重试。
     * 但那个备用地址（`195.75.129.77`）**本身是打错的废弃旧机**，永远不通
     * ⇒ 回退只会把「一次失败」变成「一次失败 + 12s 超时」，毫无意义。
     *
     * ⇒ 现在直接走下面的错误分类，**如实告诉用户真实原因**。
     */
    /**
     * ⚠️ **连接层失败** —— 区分「超时」「明文被系统拦截」「连不上」。
     *
     * 联调阶段最常见的坑：
     *   - **iOS**：`NSAllowsArbitraryLoads = false` ⇒ 系统直接拦掉明文 HTTP
     *     ⇒ RN 侧只看到 `TypeError: Network request failed`，看不出原因；
     *   - **Android**：`usesCleartextTraffic = false` ⇒ 同上。
     *
     * ⇒ 这里把原始错误**带进提示**，让联调能一眼定位。
     */
    const raw = (e as Error)?.message ?? '';
    const isTimeout = (e as Error)?.name === 'AbortError';
    /**
     * ⚠️ **iOS ATS / Android 明文拦截** 的特征：
     *   `TypeError: Network request failed`（RN fetch 的统一文案）
     *   且**请求根本没到达服务器**（无 requestId）。
     */
    const blocked =
      !isTimeout &&
      /Network request failed|NetworkError|failed to fetch|Load failed/i.test(raw);

    const msg = isTimeout
      ? '请求超时，请稍后重试'
      : blocked
        ? '无法连接服务器（可能被系统拦截明文 HTTP，请检查网络或 ATS/cleartext 配置）'
        : raw
          ? `网络异常：${raw}`
          : '网络异常，请检查网络连接';
    throw new ApiError(-1, msg);
  }
  clearTimeout(timer);

  const text = await res.text();
  let env: ApiEnvelope<T> | null = null;
  try {
    env = JSON.parse(text) as ApiEnvelope<T>;
  } catch {
    /**
     * ⚠️ **HTTP 500 返回 HTML 错误页**（2026-11-13 实测）。
     *
     * ThinkPHP 的异常处理器在「未捕获异常」时返回 **HTML 页面**
     * （`<title>系统发生错误</title>` + PDOException 堆栈），
     * **不是 JSON** ⇒ 直接抛「响应解析失败」会让用户看到天书。
     *
     * 实测会走到这里的接口：`POST /fund/exchanges`（`update_time` 截断）、
     * `POST /ipo/subscribe`（同一根因）。
     *
     * ⇒ 从 HTML 里抽出原始错误（供排查），但**给用户的只是一句通用文案**
     *   —— PHP 堆栈 / SQLSTATE 是开发者信息，不该出现在手机上。
     */
    const rawServerError = extractServerError(text) || `服务暂时不可用（HTTP ${res.status}）`;
    throw new ApiError(
      -1,
      toUserServerError(),
      undefined,
      res.status,
      rawServerError,
    );
  }

  if (!env || typeof env.code !== 'number') {
    throw new ApiError(-1, '响应格式异常', undefined, res.status);
  }

  if (env.code !== CODE_OK) {
    if (env.code === CODE_UNAUTHORIZED) {
      /**
       * ⚠️ **自动续期** —— 收到 `40100` 时先用 `refreshToken` 换新 token 并**重试一次**。
       *
       * 后端 `expiresIn: 7200`（2 小时）⇒ 用户 App 放一会儿回来就会掉登录。
       * 续期成功 ⇒ 用户无感；续期失败（refreshToken 也过期）才清理登录态。
       *
       * ⚠️ `_retried` 保证**最多重试一次**，避免 refreshToken 失效时无限循环。
       */
      if (auth && !_retried && refreshToken) {
        const renewed = await renewAccessToken();
        if (renewed) {
          return request<T>(path, { ...opts, _retried: true });
        }
      }
      /**
       * ⚠️ **未带 token 的 401 不算「登录失效」** ——
       *
       * `useSessionBootstrap` 是**异步**恢复 token 的 ⇒ App 启动初期
       * 某些页面先发请求，此时 `accessToken` 还是 `null` ⇒ 后端返 40100。
       *
       * 若此时触发 `onUnauthorized` ⇒ 会把**刚恢复**的 token 连同 store 一起清掉
       * ⇒ 用户被莫名登出。
       *
       * ⇒ 只有「**带了 token** 却仍被拒」才判定为登录失效。
       */
      if (accessToken) {
        setAccessToken(null);
        /**
         * ⚠️ **并发保护** —— 同一时刻可能有多个请求同时 401，
         *   只让**第一个**触发「登录失效」回调，其余静默。
         *   （后端 refreshToken 单次有效 ⇒ 并发续期必然有一批失败。）
         */
        if (!unauthorizedNotified) {
          unauthorizedNotified = true;
          onUnauthorized?.();
        }
      }
    }
    /**
     * ⚠️ **面向用户的文案**（2026-11-16）。
     *
     * 后端 `40100` 的原始 message 是「未登录 / token 失效」——
     * 这是**后端内部术语**，用户看不懂，而且「token 失效」会让人以为是 App 出 bug。
     * ⇒ 统一翻译（`toUserMessage`），同时把原始文案放进 `rawMessage` 供排查。
     */
    const rawMessage = env.message || '';
    const userMessage = toUserMessage(env.code, rawMessage, '请求失败');
    throw new ApiError(env.code, userMessage, env.requestId, res.status, rawMessage);
  }

  return (env.data ?? null) as T;
}

/* ------------------------------------------------------------------ *
 * 自动续期
 * ------------------------------------------------------------------ */

/**
 * ⚠️ **后端接入** —— 用 `refreshToken` 换新的 accessToken。
 *
 * ⚠️ 内部直接 `fetch`（不走 `request`）—— 否则续期接口自己返回 401 时会递归。
 *
 * ⚠️ **单飞（single-flight）** —— 后端 `refreshToken` 是**单次有效**
 *   （实测：同一个 refreshToken 第二次调用返回 `40100 refreshToken 无效`）。
 *   ⇒ 并发多个接口同时 401 时，若各自都去续期，
 *     第 1 个成功、第 2~N 个必然失败 ⇒ 失败后触发 `onUnauthorized` 把用户踢下线。
 *   ⇒ 这里用 `refreshPromise` 保证**同一时刻只有一次续期**，其余请求复用其结果。
 *
 * @returns 成功返回新的 accessToken；失败返回 `null`
 */
let refreshPromise: Promise<string | null> | null = null;

async function renewAccessToken(): Promise<string | null> {
  if (!refreshToken) return null;

  /** 已有续期在进行 ⇒ 复用同一个 Promise */
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    const rt = refreshToken;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), API_TIMEOUT);
      const res = await doFetch(`${currentBase()}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ refreshToken: rt }),
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      const env = (await res.json()) as {
        code: number;
        data?: { accessToken?: string; refreshToken?: string };
      } | null;
      if (env?.code !== CODE_OK || !env.data?.accessToken) return null;
      setAccessToken(env.data.accessToken);
      if (env.data.refreshToken) setRefreshToken(env.data.refreshToken);
      return env.data.accessToken;
    } catch {
      return null;
    } finally {
      /* 本轮续期结束 ⇒ 允许下次再发起 */
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

/** GET */
export function get<T>(path: string, opts: Omit<RequestOptions, 'method' | 'body'> = {}) {
  return request<T>(path, { ...opts, method: 'GET' });
}

/** POST */
export function post<T>(
  path: string,
  body?: unknown,
  opts: Omit<RequestOptions, 'method' | 'body'> = {},
) {
  return request<T>(path, { ...opts, method: 'POST', body });
}

/**
 * POST —— multipart/form-data（文件上传）。
 *
 * ⚠️ **不要**手动设 `Content-Type`，浏览器会自动带 boundary。
 */
export function postForm<T>(
  path: string,
  form: FormData,
  opts: Omit<RequestOptions, 'method' | 'body' | 'form'> = {},
) {
  return request<T>(path, { ...opts, method: 'POST', form });
}

/** PUT */
export function put<T>(
  path: string,
  body?: unknown,
  opts: Omit<RequestOptions, 'method' | 'body'> = {},
) {
  return request<T>(path, { ...opts, method: 'PUT', body });
}

/** DELETE */
export function del<T>(
  path: string,
  opts: Omit<RequestOptions, 'method' | 'body'> = {},
) {
  return request<T>(path, { ...opts, method: 'DELETE' });
}

/**
 * 安全调用 —— 失败返回 `fallback` 而不是抛异常。
 *
 * 用于「接口挂了也要能展示」的次要数据（行情、资讯等）。
 */
export async function safeGet<T>(
  path: string,
  fallback: T,
  opts: Omit<RequestOptions, 'method' | 'body'> = {},
): Promise<T> {
  try {
    return await get<T>(path, opts);
  } catch {
    return fallback;
  }
}
