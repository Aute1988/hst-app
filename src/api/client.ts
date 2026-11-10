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

/** 业务异常 */
export class ApiError extends Error {
  /** 业务码（`-1` = 网络/超时） */
  readonly code: number;
  /** 链路追踪 ID */
  readonly requestId?: string;
  /** HTTP 状态码 */
  readonly status?: number;

  constructor(code: number, message: string, requestId?: string, status?: number) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.requestId = requestId;
    this.status = status;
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

/** 注册「401 未登录」回调（App 启动时绑定，用于清 store + 弹登录层） */
export function setUnauthorizedHandler(fn: UnauthorizedHandler | null): void {
  onUnauthorized = fn;
}

/* ------------------------------------------------------------------ *
 * 请求
 * ------------------------------------------------------------------ */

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
    _retried = false,
  } = opts;

  if (body !== undefined && form !== undefined) {
    throw new ApiError(-1, 'body 与 form 不能同时使用');
  }

  const url = `${API_BASE}${path}${buildQuery(query)}`;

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
    res = await fetch(url, {
      method,
      headers,
      body: form !== undefined ? form : body === undefined ? undefined : JSON.stringify(body),
      signal: ctrl.signal,
    });
  } catch (e) {
    clearTimeout(timer);
    const msg =
      (e as Error)?.name === 'AbortError'
        ? '请求超时，请稍后重试'
        : '网络异常，请检查网络连接';
    throw new ApiError(-1, msg);
  }
  clearTimeout(timer);

  const text = await res.text();
  let env: ApiEnvelope<T> | null = null;
  try {
    env = JSON.parse(text) as ApiEnvelope<T>;
  } catch {
    throw new ApiError(-1, `响应解析失败（HTTP ${res.status}）`, undefined, res.status);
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
      // 续期失败 ⇒ 清 token，避免后续请求继续带脏 token
      setAccessToken(null);
      onUnauthorized?.();
    }
    throw new ApiError(env.code, env.message || '请求失败', env.requestId, res.status);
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
 * @returns 成功返回新的 accessToken；失败返回 `null`
 */
async function renewAccessToken(): Promise<string | null> {
  if (!refreshToken) return null;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), API_TIMEOUT);
    const res = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ refreshToken }),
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
  }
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
