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
  API_BASE_FALLBACK,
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

/**
 * ⚠️ **多地址回退** —— 主地址不可达时自动切到备用地址。
 *
 * 背景（2026-11-11）：主地址 `159.75.129.77`（后端确认的正式地址）全部接口可用；
 * 旧机 `195.75.129.77` 不通但同套接口在主地址上完全可用（`1111.html` 文档两处都能下）。
 *
 * 规则：
 *   - 首选 `API_BASE`；**连接层失败**（超时 / DNS / 连接拒绝）⇒ 换下一个地址重试；
 *   - 一旦某地址成功 ⇒ **记住它**（`activeBase`），后续请求直接用它，
 *     避免每次都踩一次 10s 超时；
 *   - 业务错误码（`4xxxx` / `40100`）**不触发回退** —— 换地址也解决不了。
 *
 * ⚠️ **并发安全** —— 回退必须按「**本次请求用的地址**」往后找，
 *   不能读全局 `activeBase`（否则 4 个并发请求会同时切到备用地址，
 *   后 3 个发现「没有下一个」就直接失败 ⇒ `/user/profile` 永远拿不到）。
 */
let activeBase: string | null = null;

/**
 * ⚠️ **已确认不可达的地址**（连接层失败过）。
 *
 * 背景（2026-11-11 实测）：旧机 `195.75.129.77` 不通，直连要 **10~15s** 才超时
 * ⇒ 若每个请求都先去踩一脚主地址，App 会「卡成假死」。
 *
 * ⇒ 用这个集合记住「已经确认挂了」的地址，后续请求**直接跳过**，
 *   不再重复付出超时代价（地址恢复后需手动清缓存 / 重启 App 才会重试）。
 */
const failedBases = new Set<string>();

/** 候选地址列表（去重，备用地址在后） */
function baseCandidates(): string[] {
  const list = [API_BASE, API_BASE_FALLBACK].filter(
    (b): b is string => typeof b === 'string' && b.length > 0,
  );
  return Array.from(new Set(list));
}

/**
 * 取出「从 `from` 往后」的下一个可用地址。
 *
 * ⚠️ **只看 `from` 之后** —— 保证并发请求各自从**自己用的地址**往后找，
 *   不会因为别人已经切走而找不到路。
 */
function nextBase(from: string): string | null {
  const list = baseCandidates();
  const i = list.indexOf(from);
  if (i < 0) {
    /* `from` 不在候选里（理论上不会发生）⇒ 从头挑一个没挂的 */
    return list.find((b) => !failedBases.has(b)) ?? null;
  }
  for (let k = i + 1; k < list.length; k++) {
    if (!failedBases.has(list[k])) return list[k];
  }
  return null;
}

/** 取出当前应使用的地址（跳过已确认挂掉的） */
function currentBase(): string {
  if (activeBase && !failedBases.has(activeBase)) return activeBase;
  const list = baseCandidates().filter((b) => !failedBases.has(b));
  return list[0] ?? API_BASE;
}

/**
 * ⚠️ **启动探活** —— 先探一次主地址，不通就整体切到备用地址。
 *
 * 背景（2026-11-11 实测）：
 *   - 主地址不可达时，**每个**请求都要先等它超时（Node ~10s / 浏览器 ~15s），
 *     而 App 启动时是**并发**发 4 个请求 ⇒ 白白卡 15s；
 *   - 探活一次只要 1 次往返，之后所有请求直接走可用地址。
 *
 * 探活接口用 `GET /app/info`（最轻量、无需鉴权）。
 *
 * @param timeoutMs 探活超时（毫秒）
 */
export async function probeActiveBase(timeoutMs = 3000): Promise<string> {
  if (activeBase && !failedBases.has(activeBase)) return activeBase;
  const list = baseCandidates().filter((b) => !failedBases.has(b));
  for (const base of list) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(`${base}/app/info`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        activeBase = base;
        return base;
      }
    } catch {
      /* 探活失败 ⇒ 标记并试下一个 */
    }
    clearTimeout(timer);
    failedBases.add(base);
  }
  return currentBase();
}

/**
 * ⚠️ **探活 Promise** —— 供业务请求「等探活结果」。
 *
 * 背景（2026-11-11 实测）：`useSessionBootstrap` 里的探活是**异步**的，
 *   而页面自己的 `useEffect` 会**并发**发请求（行情 / 板块 / 分布…）
 *   ⇒ 这些请求会在探活完成**之前**发出去，仍然踩主地址的超时。
 *
 * ⇒ 这里导出一个共享 Promise，业务请求 `await` 它一下即可。
 */
let probePromise: Promise<string> | null = null;

/**
 * 确保探活已完成（返回可用地址）。
 *
 * ⚠️ 业务请求在发出去之前调用它 ⇒ 不会重复踩主地址的超时。
 */
export function ensureActiveBase(): Promise<string> {
  if (activeBase && !failedBases.has(activeBase)) return Promise.resolve(activeBase);
  if (!probePromise) {
    probePromise = probeActiveBase().finally(() => {
      /**
       * ⚠️ **不要立刻置空** —— 否则并发请求各自都会再触发一次探活。
       * 探活结束后地址已经确定（`activeBase` 已设）⇒ 后续走上面的快速路径。
       * 只有**全部候选都挂了**（`activeBase` 仍为空）才需要重探。
       */
      if (!activeBase) probePromise = null;
    });
  }
  return probePromise;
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
   * ⚠️ **内部** —— 是否已重试过（防止 401 无限续期）。
   *
   * 不对外暴露语义，调用方不需要传。
   */
  _retried?: boolean;
  /**
   * ⚠️ **内部** —— 是否已尝试过备用地址（防止无限回退）。
   *
   * 不对外暴露语义，调用方不需要传。
   */
  _noFallback?: boolean;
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
    _retried = false,
  } = opts;

  if (body !== undefined && form !== undefined) {
    throw new ApiError(-1, 'body 与 form 不能同时使用');
  }

  /**
   * ⚠️ **等探活结果** —— 避免在探活完成前就把请求打到不可达的主地址。
   *
   * 背景（2026-11-11 实测）：页面在启动时**并发**发 4 个请求，
   *   而 `useSessionBootstrap` 的探活是异步的 ⇒ 这些请求会先踩主地址超时（15s）。
   *
   * ⚠️ 递归调用（回退重试）时**不能**再等，否则死循环 ⇒ 用 `_noFallback` 判定。
   */
  if (!opts._noFallback) {
    await ensureActiveBase();
  }

  /**
   * ⚠️ **本次请求使用的地址** —— 必须记在**局部变量**里。
   *
   * 原因（2026-11-11 实测）：`currentBase()` 读的是**全局** `activeBase`，
   *   而 4 个并发请求会共享它 ⇒ 请求 A 把全局切到备用地址后，
   *   请求 B/C/D 再读 `currentBase()` 拿到的已经是**备用地址**，
   *   `nextBase(备用)` 返回 `null` ⇒ **直接失败、不再重试**，
   *   结果 `/user/profile` 等 3 个请求永久拿不到数据。
   *
   * ⇒ 这里快照本次用的地址，回退时按**快照**往后找。
   */
  const base = currentBase();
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
    res = await fetch(url, {
      method,
      headers,
      body: form !== undefined ? form : body === undefined ? undefined : JSON.stringify(body),
      signal: ctrl.signal,
    });
  } catch (e) {
    clearTimeout(timer);
    /**
     * ⚠️ **多地址回退** —— 连接层失败（超时 / DNS / 拒绝）时换下一个地址重试。
     *
     * `nextBase()` 返回 `null` 表示已试完所有候选 ⇒ 直接抛错。
     * 递归调用时用 `_noFallback` 标记，避免无限回退。
     */
    if (!opts._noFallback) {
      /**
       * ⚠️ 按**本次请求的地址**（快照）往后找，而不是读全局 `activeBase`
       *   —— 否则并发请求会互相「抢走」回退机会（见上方 `base` 注释）。
       */
      const nb = nextBase(base);
      if (nb) {
        /**
         * ⚠️ 记住「这个地址已经确认挂了」——
         *   否则后续每个请求都要重新踩一次它的超时（浏览器里能到 80s+）。
         */
        failedBases.add(base);
        activeBase = nb;
        try {
          return await request<T>(path, { ...opts, _noFallback: true });
        } catch (err) {
          /**
           * ⚠️ **回退也失败** ⇒ 恢复默认顺序（下次重新从主地址试）。
           * （只有回退**成功**时才保持 `activeBase = nb`，
           *   否则会永久锁死在备用地址上。）
           */
          if (activeBase === nb) activeBase = null;
          throw err;
        }
      }
    }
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

  /**
   * ⚠️ **连接成功** ⇒ 记住这个地址，后续请求直接用它。
   * （避免主地址不可达时每次请求都先踩一次 10s 超时。）
   *
   * ⚠️ 用**本次请求的地址**（快照）判断，不能用全局 `currentBase()`。
   */
  if (!failedBases.has(base)) activeBase = base;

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
     * ⇒ 这里从 HTML 里**抽取可读信息**：
     *   ① 优先抓 SQL 错误信息（`SQLSTATE[...]`）；
     *   ② 其次抓异常类名 + 消息（`[think\db\exception\PDOException]`）；
     *   ③ 都没有 ⇒ 给出「服务暂时不可用」的兜底文案。
     */
    throw new ApiError(
      -1,
      extractServerError(text) || `服务暂时不可用（HTTP ${res.status}）`,
      undefined,
      res.status,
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
      const res = await fetch(`${currentBase()}/auth/refresh`, {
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
