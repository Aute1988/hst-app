/**
 * 7×24 实时快讯 —— **全部来自后端接口**（`GET /news/live`）。
 *
 * ⚠️ **2026-11-12：mock 已彻底删除** —— 原来的 `LIVE_POOL`（原型写死的
 *    假快讯池）+ `initLiveItems()`（随机时间戳的 10 条演示快讯）全部移除。
 *    现在只有**筛选标签 / 配色**这类纯 UI 常量保留。
 */
export interface LiveItem {
  /** 市场标签 */
  m: '港股' | '美股' | 'A股' | '宏观';
  /** 是否重要 */
  imp?: number;
  /** 正文 */
  t: string;
  /** 关联标的 */
  rel?: string[];
  /** 时间戳 */
  ts: number;
}

/** 市场标签配色 */
export const MT_COLOR: Record<LiveItem['m'], string> = {
  港股: '#E5484D',
  美股: '#3E7BF2',
  A股: '#F0912C',
  宏观: '#8C95A8',
};

/** ⚠️ **mock 已删除** —— 快讯池不再存在，快讯只来自 `GET /news/live` */
export const LIVE_POOL: Omit<LiveItem, 'ts'>[] = [];

/** 快讯筛选标签 */
export const LIVE_FILTERS = ['全部', '重要', 'A股', '港股', '美股', '宏观'] as const;

export type LiveFilter = (typeof LIVE_FILTERS)[number];

/** 筛选匹配 */
export function liveMatch(item: LiveItem, filter: LiveFilter): boolean {
  if (filter === '全部') return true;
  if (filter === '重要') return !!item.imp;
  return item.m === filter;
}

/* ------------------------------------------------------------------ *
 * 快讯（Flash）频道 —— 原型 `FLASH`
 * ------------------------------------------------------------------ */

export interface FlashItem {
  tm: string;
  m: '港股' | '美股';
  imp?: number;
  h: string;
  p: string;
  rel?: string[];
}

export const FLASH_ITEMS: FlashItem[] = [];

/** 快讯筛选标签 */
export const FLASH_FILTERS = ['所有', '港股', '美股'] as const;

export type FlashFilter = (typeof FLASH_FILTERS)[number];
