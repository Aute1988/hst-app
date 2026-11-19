/**
 * 认证与用户接口
 */
import { get, post, put, setAccessToken, setRefreshToken } from './client';
import type {
  ApiOrgCodePick,
  ApiResetPasswordResult,
  LoginResult,
  SendCodeResult,
  UserProfile,
} from './types';

/* ------------------------------------------------------------------ *
 * 1.0 / 1.0bis 领取测试机构码
 * ------------------------------------------------------------------ */

/**
 * 领取 / 预览测试机构码（`GET /auth/org-code/pick`）。
 *
 * ⚠️ **后端接入（1111 新增）** —— 2026-11-11 实测：
 *   - `num=1` → 领 1 个（`list[0].code` 即机构码）
 *   - `num=5` → 预览接下来 5 个（不消耗）
 *   - `afterId` → 游标（`nextAfterId`）
 *
 * ⚠️ 该接口**不鉴权**（`a:0`）⇒ 注册页可匿名调用。
 *
 * ⚠️ 后端实测「重复同参调用」会返回**同一批码**（幂等），不会真正消耗。
 */
export function pickOrgCodes(
  afterId = 0,
  num = 1,
): Promise<ApiOrgCodePick> {
  return get<ApiOrgCodePick>('/auth/org-code/pick', {
    query: { afterId, num },
    auth: false,
  });
}

/* ------------------------------------------------------------------ *
 * 1.1 发送邮箱验证码
 * ------------------------------------------------------------------ */

export type CodeScene = 'login' | 'register' | 'resetPassword';

/**
 * 发送邮箱验证码 —— **自动把 `testCode` 归一化成字符串**。
 *
 * ⚠️ 后端测试环境返回 `"testCode":256739`（**JSON 数字**）。
 *   ⇒ 这里统一 `String()` 转成字符串，
 *   避免调用方 `code.trim()` 抛 `TypeError`
 *   （曾导致注册/找回密码报「网络异常，请稍后重试」且请求不发）。
 */
export async function sendCode(email: string, scene: CodeScene = 'login') {
  const r = await post<SendCodeResult>('/auth/send-code', { email, scene }, { auth: false });
  if (r?.testCode !== undefined && r?.testCode !== null) {
    r.testCode = String(r.testCode);
  }
  return r;
}

/* ------------------------------------------------------------------ *
 * 1.2 密码登录
 * ------------------------------------------------------------------ */

/**
 * 密码登录 —— **自动写入 token**。
 *
 * ⚠️ **同时写入 refreshToken** —— 供 `40100` 时自动续期（见 `client.ts`）。
 */
export async function loginWithPassword(
  email: string,
  password: string,
): Promise<LoginResult> {
  const data = await post<LoginResult>(
    '/auth/login/password',
    { email, password },
    { auth: false },
  );
  if (data?.accessToken) setAccessToken(data.accessToken);
  if (data?.refreshToken) setRefreshToken(data.refreshToken);
  return data;
}

/* ------------------------------------------------------------------ *
 * 1.3 验证码登录
 * ------------------------------------------------------------------ */

export async function loginWithCode(
  email: string,
  code: string,
): Promise<LoginResult> {
  const data = await post<LoginResult>(
    '/auth/login/code',
    { email, code },
    { auth: false },
  );
  if (data?.accessToken) setAccessToken(data.accessToken);
  if (data?.refreshToken) setRefreshToken(data.refreshToken);
  return data;
}

/* ------------------------------------------------------------------ *
 * 1.4 注册
 * ------------------------------------------------------------------ */

export async function register(
  email: string,
  password: string,
  code: string,
  org: string,
): Promise<LoginResult> {
  const data = await post<LoginResult>(
    '/auth/register',
    { email, password, code, org },
    { auth: false },
  );
  if (data?.accessToken) setAccessToken(data.accessToken);
  if (data?.refreshToken) setRefreshToken(data.refreshToken);
  return data;
}

/* ------------------------------------------------------------------ *
 * 1.5 刷新 Token
 * ------------------------------------------------------------------ */

export async function refreshToken(token: string): Promise<{
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}> {
  const data = await post<{
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
  }>('/auth/refresh', { refreshToken: token }, { auth: false });
  if (data?.accessToken) setAccessToken(data.accessToken);
  if (data?.refreshToken) setRefreshToken(data.refreshToken);
  return data;
}

/* ------------------------------------------------------------------ *
 * 1.6 退出登录
 * ------------------------------------------------------------------ */

export async function logout(): Promise<void> {
  try {
    await post('/auth/logout');
  } finally {
    setAccessToken(null);
    setRefreshToken(null);
  }
}

/* ------------------------------------------------------------------ *
 * 1.6bis 重置登录密码（忘记密码）
 * ------------------------------------------------------------------ */

/**
 * 重置登录密码（`POST /auth/reset-password`）—— **不鉴权**。
 *
 * ⚠️ **后端接入（1111 新增）** —— 2026-11-11 实测：
 *   - 传对 `testCode` ⇒ `code:0`，返回 `{ resetAt }`；
 *   - 验证码错误 ⇒ `40101 验证码错误或已过期`；
 *   - ⚠️ **重置成功会作废当前 token** ⇒ 前端需清登录态并回到登录页。
 *
 * ⚠️ 验证码要先用 `sendCode(email, 'resetPassword')` 申请
 *   （scene 只认 `register` / `login` / `resetPassword`，其它值返 `40001 场景参数错误`）。
 */
export function resetLoginPassword(
  email: string,
  code: string,
  newPassword: string,
): Promise<ApiResetPasswordResult> {
  return post<ApiResetPasswordResult>(
    '/auth/reset-password',
    { email, code, newPassword },
    { auth: false },
  );
}

/* ------------------------------------------------------------------ *
 * 1.7 用户资料
 * ------------------------------------------------------------------ */

export function fetchProfile(): Promise<UserProfile> {
  return get<UserProfile>('/user/profile');
}

/* ------------------------------------------------------------------ *
 * 1.8 / 1.9 昵称 · 头像
 * ------------------------------------------------------------------ */

export function updateNickname(nickname: string) {
  return put<{ nickname: string }>('/user/profile/nickname', { nickname });
}

/**
 * 修改头像（`PUT /user/profile/avatar`）。
 *
 * ## ⚠️ 后端实测契约（2026-11-14）
 *
 * 后端**只认 `avatar` 数字索引 `0~5`**：
 *
 * | 请求体 | 后端响应 | 结论 |
 * |---|---|---|
 * | `{ avatar: 2 }` | `{ avatar: 2 }` | ✅ 生效 |
 * | `{ avatar: 6 }` / `{ avatar: -1 }` | `40001 头像索引需在0~5之间` | ✅ 校验生效 |
 * | `{ avatarImageId: "OSS_..." }` | `{ avatar: 0 }` | ❌ **静默忽略并重置为 0** |
 * | `{ avatarUrl: "http://..." }` | `{ avatar: 0 }` | ❌ 同上 |
 * | `{ url: "..." }` / `{ avatarFileId }` / `{ imageId }` | `{ avatar: 0 }` | ❌ 同上 |
 *
 * ⇒ 文档 9.1 表格中「用户头像 → `avatarImageId` → `PUT /user/profile/avatar`」
 *    **后端未实现**，详见 `docs/后端接口缺陷清单-E2E实测-2026-11-13.md`（B-31）。
 *
 * ⇒ 前端策略：**预设索引走本接口**；**自定义图片**走
 *    `POST /files/upload`（`scene=avatar`）+ 本地持久化兜底（后端修好后
 *    再把 `avatarImageId` 一并传上即可，无需改 UI）。
 *
 * @param avatar 预设头像索引 `0~5`
 */
export function updateAvatar(avatar: number) {
  return put<{ avatar: number }>('/user/profile/avatar', { avatar });
}

/**
 * 修改头像 —— **自定义图片**（后端暂不支持，见 `updateAvatar` 注释）。
 *
 * ⚠️ 后端实测：`PUT /user/profile/avatar` 传 `avatarImageId` 会被**静默忽略**，
 *    响应仍返回 `{ avatar: 0 }` ⇒ **不能依赖后端持久化图片头像**。
 *
 * ⇒ 这里**照文档契约**把 `avatarImageId` 一并提交（后端修好后自动生效），
 *    同时把图片 URL 返回给调用方，由调用方**本地持久化**（zustand persist），
 *    保证在当前版本下用户也能看到自己上传的头像。
 *
 * @param fileId 上传接口返回的 `fileId`
 * @param url 上传接口返回的绝对 URL（本地兜底展示用）
 */
export function updateAvatarImage(fileId: string, url: string) {
  return put<{ avatar: number }>('/user/profile/avatar', {
    avatarImageId: fileId,
    avatarUrl: url,
  });
}
