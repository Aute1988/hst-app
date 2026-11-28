/**
 * API 接入层 —— 统一出口
 *
 * ## 用法
 *
 * ```ts
 * import { fetchQuotes, fetchAccountStatus, loginWithPassword } from '../api';
 *
 * const quotes = await fetchQuotes('CN');
 * ```
 *
 * ## 设计约定
 *
 * 1. **代码格式** —— 对外是前端**纯代码**（`600519`），请求时自动转后端格式（`sh600519`），
 *    见 `codeAdapter.ts`；
 * 2. **字段名** —— 以实际后端返回为准（与文档有出入处已在 `types.ts` 标注）；
 * 3. **未确认接口不写** —— 后端无对应实现的接口只留接口位，见 `files.ts`。
 */

// —— 客户端 ——
export {
  ApiError,
  get,
  post,
  postForm,
  put,
  del,
  request,
  safeGet,
  setAccessToken,
  getAccessToken,
  setRefreshToken,
  getRefreshToken,
  setUnauthorizedHandler,
  probeActiveBase,
  ensureActiveBase,
} from './client';
export type { RequestOptions } from './client';

// —— 配置 ——
export {
  API_BASE,
  API_BASE_FALLBACK,
  API_TIMEOUT,
  CODE_OK,
  CODE_UNAUTHORIZED,
  ApiErr,
  EXCH_NAME,
  /** ⭐⭐ 两套后端环境（第一套 / 第二套） */
  API_ENVIRONMENTS,
  ACTIVE_ENV,
} from './config';
export type { ApiEnvelope, ApiEnvKey } from './config';

// —— 代码适配 ——
export {
  toFront,
  toBack,
  toFrontList,
  toBackList,
  rememberCode,
  exchToFront,
  guessExch,
} from './codeAdapter';

// —— 业务模块 ——
export * as auth from './auth';
export * as account from './account';
export * as market from './market';
export * as trade from './trade';
export * as fund from './fund';
export * as user from './user';
export * as content from './content';
export * as files from './files';
export * as margin from './margin';
export * as limitUp from './limitUp';
export * as socket from './socket';
/** ⭐ 自建行情后端的推送 Socket（2026-11-28） */
export * as marketSocket from './marketSocket';
export * as appConfig from './appConfig';

// —— 类型 ——
export type * from './types';
