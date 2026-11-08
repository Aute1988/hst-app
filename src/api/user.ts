/**
 * 自选 / 频道 / 偏好 / 消息
 */
import { del, get, post, put } from './client';
import { toBack, toFront } from './codeAdapter';
import type {
  ApiChannels,
  ApiMessages,
  ApiPreferences,
  ApiWatchItem,
} from './types';

/* ------------------------------------------------------------------ *
 * 6.1 ~ 6.4 自选
 * ------------------------------------------------------------------ */

export async function fetchWatchlist(
  market?: 'CN' | 'HK' | 'US',
): Promise<ApiWatchItem[]> {
  const data = await get<{ list: ApiWatchItem[] }>('/user/watchlist', {
    query: { market },
  });
  return (data?.list ?? []).map((w) => ({ ...w, code: toFront(w.code) }));
}

export function addWatch(code: string, market?: 'CN' | 'HK' | 'US') {
  return post('/user/watchlist', { code: toBack(code, market), market });
}

export function removeWatch(code: string, market?: 'CN' | 'HK' | 'US') {
  return del(`/user/watchlist/${encodeURIComponent(toBack(code, market))}`);
}

/** 6.4 自选排序 */
export function reorderWatch(codes: string[], market?: 'CN' | 'HK' | 'US') {
  return put('/user/watchlist', {
    codes: codes.map((c) => toBack(c, market)),
    market,
  });
}

/* ------------------------------------------------------------------ *
 * 6.5 / 6.6 频道顺序
 * ------------------------------------------------------------------ */

export function fetchChannels(scope = 'news'): Promise<ApiChannels> {
  return get<ApiChannels>('/user/channels', { query: { scope } });
}

export function updateChannels(scope: string, order: string[]) {
  return put<ApiChannels>('/user/channels', { scope, order });
}

/* ------------------------------------------------------------------ *
 * 6.7 / 6.8 偏好设置
 * ------------------------------------------------------------------ */

export function fetchPreferences(): Promise<ApiPreferences> {
  return get<ApiPreferences>('/user/preferences');
}

export function updatePreferences(payload: Partial<ApiPreferences>) {
  return put<ApiPreferences>('/user/preferences', payload);
}

/* ------------------------------------------------------------------ *
 * 6.9 ~ 6.11 消息
 * ------------------------------------------------------------------ */

export function fetchMessages(
  query: { cat?: string; page?: number; pageSize?: number } = {},
): Promise<ApiMessages> {
  return get<ApiMessages>('/user/messages', { query: { ...query } });
}

export function readAllMessages() {
  return post('/user/messages/read-all');
}

export function readMessage(id: string) {
  return post(`/user/messages/${encodeURIComponent(id)}/read`);
}
