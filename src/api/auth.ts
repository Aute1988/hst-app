/**
 * 认证与用户接口
 */
import { get, post, put, setAccessToken, setRefreshToken } from './client';
import type { LoginResult, SendCodeResult, UserProfile } from './types';

/* ------------------------------------------------------------------ *
 * 1.1 发送邮箱验证码
 * ------------------------------------------------------------------ */

export type CodeScene = 'login' | 'register' | 'resetPassword';

export function sendCode(email: string, scene: CodeScene = 'login') {
  return post<SendCodeResult>('/auth/send-code', { email, scene }, { auth: false });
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

export function updateAvatar(avatar: number) {
  return put<{ avatar: number }>('/user/profile/avatar', { avatar });
}
