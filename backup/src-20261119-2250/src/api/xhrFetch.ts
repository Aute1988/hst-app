/**
 * ⚠️ **旧版（XHR）fetch 实现** —— 2026-11-15
 *
 * ## 为什么需要
 *
 * RN 0.88 + New Architecture（`newArchEnabled: true`）的内置 fetch
 * 在 **multipart/form-data**（`FormData` + `{uri,name,type}` 三元组）上**发不出去**：
 *
 * ```
 * POST /files/upload  ← 后端 nginx access log 里从未出现
 * ```
 * ⇒ 请求压根没出网，客户端抛 `TypeError: Network request failed`
 * ⇒ 前端弹「网络异常，请稍后重试」。
 *
 * 而 RN 的 **`XMLHttpRequest` 走的仍是老网络栈**（`RCTNetworking`），
 * multipart 支持完善 ⇒ 用它做一份 fetch 兼容实现即可绕开。
 *
 * ## 兼容性
 *
 * 实现 RN `fetch` 的常用子集：
 *   - `method` / `headers` / `body`（string / FormData / Blob）
 *   - `response.text()` / `response.json()` / `response.headers`
 *   - `response.ok` / `response.status` / `response.statusText`
 *   - `AbortController` 取消
 *
 * ⚠️ 已知限制：**不支持 `ReadableStream` 请求体**（本项目未用到）。
 */

 

type HeadersInit = Record<string, string> | [string, string][] | Headers;

/** 把各种 `HeadersInit` 归一化成普通对象 */
function normalizeHeaders(init?: HeadersInit): Record<string, string> {
  const out: Record<string, string> = {};
  if (!init) return out;
  if (Array.isArray(init)) {
    init.forEach(([k, v]) => {
      out[k] = v;
    });
    return out;
  }
  if (typeof (init as Headers).forEach === 'function' && !Array.isArray(init)) {
    (init as Headers).forEach((v, k) => {
      out[k] = v;
    });
    return out;
  }
  Object.keys(init as Record<string, string>).forEach((k) => {
    out[k] = (init as Record<string, string>)[k];
  });
  return out;
}

/** 最小 Response 兼容层 */
class XHRResponse {
  readonly status: number;
  readonly statusText: string;
  readonly ok: boolean;
  readonly headers: Record<string, string>;
  private readonly _body: string;

  constructor(status: number, statusText: string, body: string, headers: Record<string, string>) {
    this.status = status;
    this.statusText = statusText;
    this.ok = status >= 200 && status < 300;
    this._body = body;
    this.headers = headers;
  }

  text(): Promise<string> {
    return Promise.resolve(this._body);
  }

  json(): Promise<any> {
    return Promise.resolve(JSON.parse(this._body));
  }

  blob(): Promise<any> {
    return Promise.resolve(this._body);
  }
}

/**
 * XHR 版 fetch。
 *
 * @param url     地址
 * @param init    fetch 配置
 */
export function xhrFetch(
  url: string,
  init: {
    method?: string;
    headers?: HeadersInit;
    body?: any;
    signal?: AbortSignal;
  } = {},
): Promise<any> {
  return new Promise((resolve, reject) => {
    const method = (init.method || 'GET').toUpperCase();
    const headers = normalizeHeaders(init.headers);

    /**
     * ⚠️ **FormData 必须让 XHR 自己设 `Content-Type`**
     *    （手写 multipart boundary 会被后端解析失败）。
     */
    const isFormData =
      typeof FormData !== 'undefined' && init.body instanceof FormData;

    const xhr = new XMLHttpRequest();
    xhr.open(method, url, true);

    Object.keys(headers).forEach((k) => {
      if (isFormData && k.toLowerCase() === 'content-type') return;
      try {
        xhr.setRequestHeader(k, headers[k]);
      } catch {
        /* 非法头名忽略 */
      }
    });

    /** 取消 */
    const onAbort = () => {
      try {
        xhr.abort();
      } catch {
        /* ignore */
      }
      const err = new Error('Aborted');
      err.name = 'AbortError';
      reject(err);
    };
    if (init.signal) {
      if (init.signal.aborted) {
        onAbort();
        return;
      }
      init.signal.addEventListener('abort', onAbort);
    }

    xhr.onload = () => {
      init.signal?.removeEventListener('abort', onAbort);
      const respHeaders: Record<string, string> = {};
      const raw = xhr.getAllResponseHeaders?.() || '';
      raw
        .split(/\r?\n/)
        .filter(Boolean)
        .forEach((line) => {
          const i = line.indexOf(':');
          if (i > 0) respHeaders[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
        });
      resolve(new XHRResponse(xhr.status, xhr.statusText, xhr.responseText ?? '', respHeaders));
    };

    xhr.onerror = () => {
      init.signal?.removeEventListener('abort', onAbort);
      const err = new Error('Network request failed');
      reject(err);
    };

    xhr.ontimeout = () => {
      init.signal?.removeEventListener('abort', onAbort);
      const err = new Error('Timeout');
      err.name = 'AbortError';
      reject(err);
    };

    xhr.onabort = () => {
      init.signal?.removeEventListener('abort', onAbort);
      const err = new Error('Aborted');
      err.name = 'AbortError';
      reject(err);
    };

    try {
      xhr.send(init.body ?? null);
    } catch (e) {
      init.signal?.removeEventListener('abort', onAbort);
      reject(e);
    }
  });
}
