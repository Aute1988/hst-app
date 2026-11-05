/**
 * 实时行情引擎 —— 对应原型 `index.html` 的 `tick()` / `tickClock()`
 *
 * 原型逻辑：
 *   setInterval(tick, 1500);
 *   function tick(){
 *     if(!REFRESH){tickClock();return}
 *     const changed=[];
 *     Object.values(Q).forEach(x=>{if(!x.live||Math.random()<.45)return;
 *       const old=x.p; x.p=+(x.p*(1+(Math.random()-.495)*x.vol)).toFixed(x.d);
 *       if(x.p!==old)changed.push(x.k)});
 *     changed.forEach(k=>{ ... e.classList.remove('flash'); void e.offsetWidth; e.classList.add('flash') ... });
 *     tickClock();
 *   }
 *
 * RN 实现：
 *   - 模块级单例 store，任何页面订阅同一份行情
 *   - `useLiveQuote(code)` 订阅单个标的，返回最新价 / 涨跌 / 方向
 *   - 价格变化时 `useFlash` 播放 `.flash { animation: fl .6s }` 等价动画
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { QUOTES, findQuote, ALL_QUOTES } from '../data/quotes';
import { direction } from '../utils/format';
import { isAuditFrozen } from '../utils/audit';
import type { Quote } from '../types/market';

/** 实时价格表（覆盖静态 QUOTES.p） */
const prices: Record<string, number> = {};
/** 订阅者集合 */
const listeners = new Set<() => void>();
/** 全局版本号（递增触发重渲染） */
let version = 0;

let timer: ReturnType<typeof setInterval> | null = null;

/** 是否开启实时刷新（对应原型 `REFRESH` 偏好开关） */
let refreshEnabled = true;

function emit() {
  version += 1;
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  ensureTimer();
  return () => {
    listeners.delete(cb);
  };
}

function getVersion() {
  return version;
}

/** 执行一次行情跳动 */
function tick() {
  if (!refreshEnabled) return;
  /**
   * ⚠️ 审计冻结开关 —— 见 `src/utils/audit.ts`。
   *    审计时原型与 RN 两边都在随机跳动行情（`Math.random()`），
   *    价格文本必然对不上，故审计期间统一冻结为静态价。
   */
  if (isAuditFrozen()) return;
  let changed = false;
  /**
   * ⚠️ 遍历「主行情表 + 板块成分股表」：
   *   行业板块详情页的成分股不在 `QUOTES` 里（见 `src/data/sectorStocks.ts`），
   *   若不纳入 tick，其价格将永远静止。
   */
  Object.keys(ALL_QUOTES).forEach((code) => {
    const x = ALL_QUOTES[code];
    if (!x.live) return;
    if (Math.random() < 0.45) return;
    const base = prices[code] ?? x.p;
    const vol = x.vol ?? 0.0006;
    const next = Number((base * (1 + (Math.random() - 0.495) * vol)).toFixed(x.d));
    if (next !== base) {
      prices[code] = next;
      changed = true;
    }
  });
  if (changed) emit();
}

function ensureTimer() {
  if (timer) return;
  timer = setInterval(tick, 1500);
}

/** 关闭/开启实时刷新（设置页「行情刷新」开关） */
export function setLiveRefresh(on: boolean) {
  refreshEnabled = on;
  if (on) ensureTimer();
}

/** 当前是否开启实时刷新 */
export function isLiveRefresh(): boolean {
  return refreshEnabled;
}

/** 清空实时价格内存缓存（设置页「清除缓存」） */
export function resetLivePrices(): void {
  Object.keys(prices).forEach((k) => {
    delete prices[k];
  });
  emit();
}

/* ------------------------------------------------------------------ *
 * 行情时钟 —— 对应原型 `tickClock()` / `data-clock`
 * ------------------------------------------------------------------ */

/** 格式化为 `MM-DD HH:mm:ss` */
export function formatClock(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/** 格式化为 `HH:mm` */
export function formatHm(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 订阅行情时钟（每秒刷新） */
export function useMarketClock(): string {
  const [, force] = useState(0);
  useEffect(() => {
    const id = setInterval(() => force((v) => v + 1), 1000);
    return () => clearInterval(id);
  }, []);
  return formatClock(new Date());
}

/* ------------------------------------------------------------------ *
 * 单标的行情订阅
 * ------------------------------------------------------------------ */

export interface LiveQuote {
  /** 最新价 */
  p: number;
  /** 昨收 */
  prev: number;
  /** 涨跌额 */
  change: number;
  /** 涨跌幅（%） */
  pct: number;
  /** 方向 */
  dir: 'up' | 'down' | 'flat';
  /** 原始静态行情 */
  raw: Quote;
}

/** 订阅单个标的的实时行情 */
export function useLiveQuote(code: string): LiveQuote {
  useSyncExternalStore(subscribe, getVersion, getVersion);
  /**
   * ⚠️ 用 `findQuote()`：行业板块的成分股不在主行情表 `QUOTES` 里
   *   （见 `src/data/sectorStocks.ts`）。
   */
  const raw = findQuote(code);
  const p = prices[code] ?? raw?.p ?? 0;
  const prev = raw?.prev ?? p;
  const change = p - prev;
  const pct = prev ? (change / prev) * 100 : 0;
  return {
    p,
    prev,
    change,
    pct,
    dir: direction(change),
    raw: raw ?? ({} as Quote),
  };
}

/**
 * 订阅价格变化并返回「变化标记」。
 * 用于触发 `.flash` 动画（价格刷新时闪一下）。
 */
export function usePriceTick(code: string): number {
  const { p } = useLiveQuote(code);
  const last = useRef(p);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (p !== last.current) {
      last.current = p;
      setTick((t) => t + 1);
    }
  }, [p]);
  return tick;
}

/** 批量订阅：返回 code → 最新价 的映射 */
export function useLivePriceMap(codes: string[]): Record<string, number> {
  const v = useSyncExternalStore(subscribe, getVersion, getVersion);
  return useCallback(() => {
    const map: Record<string, number> = {};
    codes.forEach((c) => {
      map[c] = prices[c] ?? QUOTES[c]?.p ?? 0;
    });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codes, v])();
}
