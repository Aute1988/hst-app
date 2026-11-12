/**
 * 财报日历 / 财报前瞻 —— **全部来自后端接口**。
 *
 * 来源：原型 `组件/市场/13_港股·财报日历.html`、`组件/资讯/22_财报前瞻卡.html`
 *
 * ⚠️ **2026-11-12：mock 已彻底删除** —— 后端接口
 *   `GET /news/earnings-preview` / `GET /news/earnings-calendar`
 *   是唯一数据源；此处只保留**空占位**（供类型 / 引用兼容）。
 */
import type React from 'react';

export interface EarningsItem {
  /** 代码 */
  code: string;
  /** 名称 */
  name: string;
  /** 发布时间描述 */
  when: string;
  /** 预估营收增速 */
  rev: number;
  /** 预估净利润增速 */
  profit: number;
  /** 前瞻标题（仅头部那条） */
  preview?: string;
  /** Logo 组件 */
  logo?: React.ComponentType<{ size?: number; color?: string }>;
  /** Logo 文本（无图标时用） */
  logoText?: string;
}

/** 财报前瞻（头部大卡）—— ⚠️ 空占位，实际值来自后端 */
export const EARNINGS_PREVIEW: EarningsItem = {
  code: '',
  name: '',
  when: '',
  rev: 0,
  profit: 0,
  preview: '',
  logo: undefined,
  logoText: '',
};

/** 财报日历列表 —— ⚠️ 空占位，实际值来自后端 */
export const EARNINGS_LIST: EarningsItem[] = [];
