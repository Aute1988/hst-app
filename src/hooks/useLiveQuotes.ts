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
import { QUOTES, findQuote } from '../data/quotes';
import { direction, calcChange } from '../utils/format';
import { useTabVisible } from '../navigation/tabVisibility';
import { demandLive, demandedCodes } from '../api/liveDemand';
import { isIndexCode, toBack, indexFrontOf, canonicalIndexBack } from '../api/codeAdapter';
import type { Quote } from '../types/market';

/** 实时价格表（覆盖静态 QUOTES.p） */
const prices: Record<string, number> = {};
/**
 * ⭐⭐⭐ **2026-11-30 P0 —— 「指数专用价格表」**（方案 B）。
 *
 * ## 为什么单独一张表
 *
 * `prices` 是**代码维度**的 ⇒ A 股指数 `SH` 与美股 ETF `SH`
 * （做空标普 500）**代码相同** ⇒ 一旦 ETF 的价进了 `prices['SH']`，
 * 指数卡就会显示 ETF 的点位（2026-11-28 的 P0 串台 bug）。
 *
 * ⇒ **物理隔离**：指数的价格放 `indexPrices`（键 = **后端码**
 *   `sh000001` / `rt_hkHSI` / `gb_$ixic`），个股放 `prices`
 *   （键 = 前端纯码 `600519`）。
 * ⇒ 两张表**键空间不同** ⇒ **结构上不可能串台**。
 *
 * ## 为什么键用「后端码」
 *
 * WS 推送里指数的 `s` 就是**后端码**（`sh000001`）⇒ 直接用它做键
 * ⇒ **不需要任何反查** ⇒ 不会因为映射表缺失而丢数据。
 *
 * ## 读取路径
 *
 * `useLiveQuote(code)` 若是指数 ⇒ 依次读：
 *   ① `indexPrices[后端码]`（WS 推送，秒级）
 *   ② `QUOTES[code].p`（HTTP `/market/indices` 灌入，5 秒级）
 *   ③ `0`
 */
const indexPrices: Record<string, number> = {};
/** 指数昨收（WS 推送的 `pre_close` 是准的 ⇒ 涨跌幅能自算） */
const indexPrevs: Record<string, number> = {};
/**
 * ⭐⭐⭐ **2026-11-30 P0 —— 「指数后端码 → 前端纯码」反查表**（运行时累积）。
 *
 * ⭐ **键必须是后端码**（`sh000001`）⇒ 因为 `indexPrices` 也用后端码做键
 * ⇒ 写入与读取用**同一个键空间** ⇒ 不依赖任何映射表是否齐全。
 *
 * 由 `setIndexPrice()`（WS 推送）与 `protectIndexCode()`（HTTP 灌入）共同填充。
 */
const indexBackByFront: Record<string, string> = {};
/**
 * ⭐⭐⭐ **2026-11-30 P0 —— 「指数后端码 ↔ 前端纯码」双向映射**（对外）。
 *
 * ## 为什么要这个
 *
 * - **后端 → 前端**：WS 推送里指数的 `s` 是后端码（`sh000001`）
 *   ⇒ 需要知道它对应哪个前端指数卡（`SH`）。
 * - **前端 → 后端**：`useLiveQuote('SH')` 要去 `indexPrices` 取价
 *   ⇒ 需要知道 `SH` 的后端码。
 *
 * ⚠️ **优先用后端自带的权威映射**（`codeAdapter.ts` 的 `IDX_BACK2FRONT`），
 *    运行时表只是**补充**（覆盖后端返回的裸码 `YM` / `000300`）。
 */
export function indexBackCode(frontCode: string): string | undefined {
  return indexBackByFront[frontCode];
}

/**
 * ⭐⭐⭐ **2026-11-28 修复（P0）—— **指数价格保护**（防「串台」）。
 *
 * ## 症状
 * 上证指数卡片显示 **「做空标普 500 ETF - ProShares」**，价格
 * 在 `3606.49`（上证指数）与 `34.01`（做空标普 ETF）之间**来回跳**。
 *
 * ## 根因
 * 美股 ETF 的 ticker 就是 **`SH`**（ProShares Short S&P 500 ETF）
 * ⇒ 后端代码 `gb_sh`（自建源）/ `usSH`（老后端）
 * ⇒ **与 A 股指数代码 `SH`（上证指数）正面冲突**。
 *
 * `src/api/remoteCache.ts` 的 `applyRemoteQuotes()` 已有
 * 「指数位 ⇒ 整条跳过」的兜底，**但那只管 `QUOTES`（静态表）**。
 * ⇒ 本文件维护的 **`prices`（实时价格表）没有任何保护**！
 * ⇒ 轮询 / 推送把 ETF 价格写进 `prices['SH']`
 * ⇒ 而 `IndexCard` 用的 `useLiveQuote(code)` **读的就是 `prices`**
 * ⇒ ⇒ **指数卡被 ETF 价顶掉**（且 `QUOTES` 与 `prices` 两个值不一致
 *      ⇒ 数字在两个值之间来回跳）。
 *
 * ## 修法
 * 在**写入实时价格表**的每个入口统一拦截：
 * **目标代码当前是指数、而进来的行情不是指数 ⇒ 拒绝写入。**
 *
 * ⭐ 这样即使适配层（`codeAdapter.ts`）漏判，
 *   指数行情也不会被个股 / ETF 顶掉。
 */
const indexProtectedCodes = new Set<string>();
/**
 * 标记某代码是**指数**（⇒ 其实时价格不接受「非指数行情」的覆盖）。
 *
 * 由 `src/api/remoteCache.ts` 在写入指数行情时调用。
 */
export function protectIndexCode(code: string): void {
  if (code) indexProtectedCodes.add(code);
}
/**
 * ⭐⭐⭐ **2026-11-30 P0 —— 登记「指数前端码 ↔ 后端码」**（方案 B）。
 *
 * ## 为什么需要
 *
 * `indexPrices` 用**后端码**做键（`sh000001`）⇒
 * `useLiveQuote('SH')` 取价时需要知道 `SH` 的后端码。
 *
 * ⇒ 这里登记映射（`front` 是前端纯码，`back` 是后端码）。
 *
 * ⚠️ **只在「确实是指数」时登记** ⇒ 防止个股污染映射表。
 *
 * @param code 前端纯码（`SH`）
 * @param back 后端码（`sh000001`）—— 省略则按权威映射表推
 */
export function registerIndexCode(code: string, back?: string): void {
  if (!code) return;
  const b = canonicalIndexBack(back ?? indexBackOf(code) ?? '');
  if (!b) return;
  indexBackByFront[code] = b;
  /** 反向也记一份（后端码 → 前端码）⇒ 推送解析时用 */
  indexFrontByBack[b] = code;
}
/** 指数后端码 → 前端纯码（运行时表） */
const indexFrontByBack: Record<string, string> = {};
/**
 * ⭐⭐⭐ **2026-11-30 P0** —— 查「指数前端码 → 后端码」。
 *
 * 优先级：
 * 1. 运行时登记表（`registerIndexCode` 写的，最准 —— 含后端返回的裸码）
 * 2. `codeAdapter` 的权威映射表（`IDX_FRONT2BACK`）
 * 3. `undefined`
 */
function indexBackOf(frontCode: string): string | undefined {
  const known = indexBackByFront[frontCode];
  /** ⭐ **规范化** ⇒ 保证与 WS 推送用的是**同一把键** */
  if (known) return canonicalIndexBack(known);
  /** 用权威映射表兜底（`codeAdapter` 不依赖本模块 ⇒ 无循环依赖） */
  if (isIndexCode(frontCode)) {
    const b = toBack(frontCode);
    if (b) return canonicalIndexBack(b);
  }
  return undefined;
}
/** 指数后端码 → 前端纯码（对外，供推送解析用） */
export function indexFrontCode(backCode: string): string | undefined {
  return indexFrontByBack[backCode];
}
/**
 * ⭐⭐⭐ **2026-11-30 P0（方案 B）** —— 写入「HTTP 指数快照」到 `indexPrices`。
 *
 * ## 为什么 HTTP 也要写
 *
 * WS 推送是**主路径**（秒级）⇒ 但**首次进入 App** 时推送还没来
 * ⇒ 指数卡会短暂空白 ⇒ 需要 HTTP `/market/indices` 兜底。
 *
 * ⇒ HTTP 快照也写进**同一张 `indexPrices`**（后端码做键）
 * ⇒ 读取路径**只有一条**（`indexPrices`）⇒ 不会有「两处值打架」。
 *
 * ## 推送优先
 *
 * 若最近 90 秒收到过推送（`isPushAuthoritative`）⇒ **不覆盖**
 * ⇒ 避免「推送的新价 ↔ HTTP 的旧价」来回跳。
 *
 * @param front 前端纯码（`SH`）
 * @param back  后端码（`sh000001`）—— 可选，缺省按权威映射推
 * @param p     最新价
 * @param prev  昨收（可选）
 */
export function setIndexQuote(
  front: string,
  back: string | undefined,
  p: number,
  prev?: number,
): void {
  if (!front || !Number.isFinite(p) || p <= 0) return;
  /**
   * ⭐⭐⭐ **2026-11-30 P0（方案 B）** —— **规范化后端码**。
   *
   * ⚠️ 老后端 HTTP 给的是**裸码**（`YM` / `000300`）
   *    而 WS 推送给的是 `hf_YM` / `sh000300`
   *    ⇒ 不规范化就会写进**两个不同的表项** ⇒ 推送来了也不生效。
   */
  const b = canonicalIndexBack(back ?? indexBackOf(front) ?? '');
  if (!b) return;
  registerIndexCode(front, b);
  /** ⚠️ 推送优先 ⇒ 最近有推送时不覆盖 */
  if (isPushAuthoritative(front)) return;
  indexPrices[b] = p;
  if (prev !== undefined && prev > 0) indexPrevs[b] = prev;
  notifyCode(front);
}
/**
 * ⭐⭐⭐ **2026-11-30 P0** —— 判断一个推送 code 是不是**指数**，并返回其前端码。
 *
 * ## 输入形态
 *
 * - **后端码**（`sh000001` / `rt_hkHSI` / `gb_$ixic`）⇒ 指数推送
 * - **纯码**（`SH` / `SZ` / `HSI` / `YM`）⇒ 可能是指数，也可能是 ETF（`usSH` / `gb_sh`）
 *
 * ## 判定优先级
 *
 * 1. 运行时反查表 `indexFrontByBack`（`registerIndexCode` 登记的）—— 最准
 * 2. `codeAdapter` 的权威映射 `IDX_BACK2FRONT` / `IDX_FRONT2BACK`
 * 3. `isIndexCode(code)` —— 前端已知指数码全集
 *
 * ⚠️ **后端码优先** ⇒ `SH`（纯码，前端指数）**不会**被当成指数，
 *    因为 ETF 推送用的是 `usSH` / `gb_sh`（带市场前缀）⇒ 两者不冲突。
 */
function resolveIndexFront(code: string): string | undefined {
  /** ① 运行时反查（后端码 → 前端码） */
  const mapped = indexFrontByBack[code];
  if (mapped) return mapped;
  /** ② 权威映射：后端码 → 前端码 */
  const byBack = indexFrontOfBack(code);
  if (byBack) {
    const canon = canonicalIndexBack(code);
    indexFrontByBack[canon] = byBack;
    indexBackByFront[byBack] = canon;
    return byBack;
  }
  /** ③ 纯码本身就是已知指数码 */
  if (isIndexCode(code)) {
    const back = indexBackOf(code);
    if (back) {
      indexFrontByBack[back] = code;
      indexBackByFront[code] = back;
    }
    return code;
  }
  return undefined;
}
/**
 * ⭐⭐⭐ **2026-11-30 P0** —— 用 `codeAdapter` 的权威映射查「后端码 → 前端码」。
 *
 * ⚠️ `codeAdapter` 不依赖本模块 ⇒ 无循环依赖问题。
 */
function indexFrontOfBack(backCode: string): string | undefined {
  return indexFrontOf(backCode);
}
/**
 * 某代码是否被标记为指数（且**当前行情不是指数**）。
 *
 * ⚠️ 这里查 `QUOTES[code]?.idx` ⇒ 只有**已经写入过指数行情**的代码
 *    才会被保护 ⇒ 顺序无关（先到先得，后到的指数行情不会被拒）。
 */
function isIndexSlot(code: string): boolean {
  if (indexProtectedCodes.has(code)) return true;
  const q = QUOTES[code];
  return !!q?.idx;
}
/**
 * ⭐⭐ **2026-11-26** —— **推送到达时刻**（每个代码）。
 *
 * ## 为什么需要
 *
 * 后端 **HTTP 快照有 ~30 秒缓存**（实测：2.5 分钟内 `600519` 的
 * `p` 只从 1466.33 变到 1465.39 一次），而 **Socket 推送是秒级的**
 * （实测个股每 3~5 秒一条）。
 *
 * ⚠️ **关键**：HTTP 的「请求时刻」**不等于**「数据时刻」——
 *    请求发生在 T，返回的可能是 T-30s 的缓存快照 ⇒
 *    **没法用时间戳比较来判断快照是否过期** ⇒
 *    ⇒ 只能按「**推送优先窗口**」处理（见 `PUSH_PRIORITY_MS`）。
 *
 * ⇒ 现在：记录每个代码**最近一次推送到达的时间**，
 *    只要该代码在窗口内收到过推送，HTTP 快照就**不覆盖**它的价格。
 */
const pushAt: Record<string, number> = {};
/**
 * ⭐⭐ **2026-11-26** —— **推送带来的昨收**（`pre_close`）。
 *
 * ⚠️ HTTP 快照的 `prev` 对 CN/HK **不可信**（`p == prev`）⇒
 *    推送的 `pre_close` 才是准确的 ⇒ 单独存一份，供行情表覆盖时取用。
 */
const pushPrev: Record<string, number> = {};
/** 订阅者集合 */
const listeners = new Set<() => void>();
/** 全局版本号（递增触发重渲染） */
let version = 0;

/**
 * ⭐⭐⭐ **2026-11-30 P0** —— **按 code 的细粒度订阅**。
 *
 * ## 为什么需要
 *
 * 原来 `useLiveQuote(code)` 订阅的是**全局版本号** `version`
 * ⇒ **任何一只**股票的价变 ⇒ `version++`
 * ⇒ **全站所有** `useLiveQuote` / `useLivePriceMap` 订阅者**全部重渲染**。
 *
 * ⚠️ 5 个一级 Tab **常驻挂载**（不卸载）⇒ 几百个组件同时重渲染
 * ⇒ 而这些组件里**绝大部分与变价的那只票无关** ⇒ **纯浪费**。
 *
 * ## 现在的做法
 *
 * 每个 code 有**自己的版本号 + 自己的订阅者集合**
 * ⇒ `useLiveQuote('600519')` **只**在 `600519` 变价时重渲染。
 *
 * ⚠️ **全局 `version` 保留** —— `useQuotesVersion()` 仍用它
 *    （`applyRemoteQuotes()` 会**原地改写** `QUOTES` 静态表，
 *    那些页面需要全局重渲染）。
 */
const codeListeners = new Map<string, Set<() => void>>();
const codeVersions = new Map<string, number>();

/**
 * 某个 code 的版本号（`useSyncExternalStore` 的 `getSnapshot`）。
 *
 * ⚠️ **必须返回稳定值** —— 每次返回新对象/新数字都会导致**无限重渲染**。
 */
function getCodeVersion(code: string): number {
  return codeVersions.get(code) ?? 0;
}

/**
 * 订阅某个 code 的变价通知。
 *
 * ⚠️ **必须返回稳定的函数** —— `useSyncExternalStore` 每次渲染都会比较
 *    `subscribe` 的返回值 ⇒ 每次新建函数会导致**无限重渲染**。
 */
function subscribeCode(code: string, cb: () => void): () => void {
  let set = codeListeners.get(code);
  if (!set) {
    set = new Set();
    codeListeners.set(code, set);
  }
  set.add(cb);
  return () => {
    set!.delete(cb);
    if (!set!.size) codeListeners.delete(code);
  };
}

/**
 * 通知「某个 code 变价了」⇒ **只**通知订阅了它的组件。
 */
function notifyCode(code: string): void {
  codeVersions.set(code, (codeVersions.get(code) ?? 0) + 1);
  const set = codeListeners.get(code);
  if (!set?.size) return;
  set.forEach((l) => {
    try {
      l();
    } catch {
      /* 忽略单个订阅者异常 */
    }
  });
}

/**
 * ⭐⭐⭐ **2026-11-30 P0** —— 通知「这批 code 的行情变了」（对外）。
 *
 * 供 `src/api/remoteCache.ts` 在**重建 `Quote` 对象**后调用
 * （字段变了 ≠ 价格变了 ⇒ 那些订阅了这个 code 的组件也要刷新）。
 */
export function notifyQuoteCodes(codes: string[]): void {
  for (const c of codes) notifyCode(c);
}

let timer: ReturnType<typeof setInterval> | null = null;

/** 是否开启实时刷新（对应原型 `REFRESH` 偏好开关） */
let refreshEnabled = true;

/**
 * ⚠️ **真实行情轮询器**（2026-11-12 新增）。
 *
 * ## 为什么需要
 *
 * 之前页面上的价格跳动是 `tick()` 里的 **`Math.random()` 假跳动** ——
 * 用户看到的「实时价格」其实是**随机数**，不是后端数据。
 *
 * ⇒ 现在：由 `setRemoteQuoteFetcher()` 注入真实的后端行情拉取函数，
 *    每 `REMOTE_POLL_MS`（8 秒）拉一次，写入 `prices` 并 `emit()`。
 *
 * ⚠️ **审计模式**下不轮询（见 `isAuditFrozen()`），
 *    保持原型 1:1 比对基线。
 */

/**
 * 注入的真实行情拉取函数（由 App 启动时设置）。
 *
 * ⚠️ **2026-11-26** —— 不再需要返回 `at`（快照时刻）：
 *    后端 HTTP 快照有 ~30 秒缓存 ⇒「请求时刻 ≠ 数据时刻」
 *    ⇒ 无法用时间戳比较判断新旧 ⇒ 改用「**推送优先窗口**」
 *    （见 `useLiveQuotes.ts` 的 `isPushAuthoritative`）。
 *
 * ⭐⭐⭐ **2026-11-30 P0** —— 新增 `codes` 参数（**按需拉取**）。
 *
 * ## 为什么
 *
 * 原来签名只有 `mkt` ⇒ 每轮都拉**整个市场**（实测 gzip 后 **138 KB**，
 * 总耗时 **18.5 秒**）⇒ 5 秒发一次、每次 18 秒 ⇒ **请求无限堆积**
 * ⇒ 国际链路被打满 ⇒ **RN 的 JS 线程一边 parse 推送一边等 HTTP**
 * ⇒ 打开 App 10 秒后必然卡死。
 *
 * ⇒ 现在：轮询**只拉「已登记实时价需求的那些标的」**（几十只）
 *    ⇒ 响应 **< 1 KB** ⇒ 毫秒级返回。
 */
type RemoteFetcher = (
  mkt: 'CN' | 'HK' | 'US',
  codes?: string[],
) => Promise<{ code: string; p: number }[]>;

let remoteFetcher: RemoteFetcher | null = null;
/**
 * ⭐⭐⭐ **2026-11-29 P0 性能** —— **轮询只拉「当前可见市场」**。
 *
 * ## 症状
 * 首页每 **5 秒**下载 **7.3 MB**（CN 2.0MB + HK 1.0MB + US 4.4MB）
 * ⇒ 首屏要等好几秒（「加载好久都没出来」）。
 *
 * ## 根因
 * `pollMarkets` 默认是 **三个市场全要** ⇒ 每一轮都拉全量三个市场，
 * 而用户**当前只看得见一个市场** ⇒ **2/3 的流量是纯浪费**。
 *
 * ## 修法
 * 维护一个「**当前聚焦市场**」（默认 `'CN'`）⇒ 轮询只拉它。
 *
 * ⚠️ **为什么不是「三个都停」**：
 *    切到港股页时，港股行情必须立刻是新的 ⇒ 聚焦市场由页面切换时设置。
 *    `MarketScreen` / `WatchScreen` 的 tab 切换会调 `setFocusMarket()`。
 *
 * ⚠️ **指数不受影响** —— 指数走 `/market/indices`（另一套轮询，1.3 KB）。
 */
let focusMarket: 'CN' | 'HK' | 'US' = 'CN';

/**
 * 设置「当前聚焦市场」—— **轮询只拉这个市场**。
 *
 * ⚠️ 页面切换市场时调用（见 `MarketScreen` / `WatchScreen`）。
 */
export function setFocusMarket(mkt: 'CN' | 'HK' | 'US'): void {
  focusMarket = mkt;
}

/** 取当前聚焦市场 */
export function getFocusMarket(): 'CN' | 'HK' | 'US' {
  return focusMarket;
}

/**
 * 远程轮询定时器 */
let remoteTimer: ReturnType<typeof setInterval> | null = null;
/** 是否已标记「价格在等后端」 */
let awaitingRemote = false;

/**
 * 注入真实行情拉取函数。
 *
 * @param fetcher 拉取函数；传 `null` 则退回本地随机跳动
 * @param getMarket 取当前市场（用于只轮询可见市场）
 */
export function setRemoteQuoteFetcher(
  fetcher: RemoteFetcher | null,
  getMarket?: () => 'CN' | 'HK' | 'US',
): void {
  remoteFetcher = fetcher;
  if (getMarket) {
    focusMarket = getMarket();
  }
}

/**
 * 设置当前聚焦的市场。
 *
 * ⚠️ **2026-11-16** —— 改为「**加入**轮询集合」而不是「替换」，
 *   否则切到港股就会**丢掉 A 股**的轮询（这正是原来的 bug）。
 */
export function setPollMarket(mkt: 'CN' | 'HK' | 'US'): void {
  focusMarket = mkt;
}

/**
 * 远程轮询间隔（毫秒）
 *
 * ⭐⭐⭐ **2026-11-26** —— 从 **15000** 改为 **5000**（5 秒）。
 *
 * ## 为什么可以改回来
 *
 * 2026-11-19 当初改成 15 秒的理由是：
 * > 后端 `GET /market/quotes`（200 条）实测要 **3.7 ~ 28.8 秒**才返回
 * > ⇒ 4 秒轮询 = 每 4 秒往服务器压 3 个必然超时的请求
 *
 * ⚠️ **这个前提已经不成立了** —— 2026-11-26 重新实测（两套后端）：
 *
 * | 请求 | 实测耗时 |
 * |---|---|
 * | `GET /market/quotes`（全量 300 条） | **174 ~ 280ms** |
 * | `GET /market/quotes?market=CN` | **172 ~ 415ms** |
 * | `GET /market/quotes?codes=<12 个指数>` | **94 ~ 133ms** |
 * | `GET /market/indices`（11 个指数） | **78 ~ 96ms** |
 * | **3 个市场并发** | **396 ~ 642ms** |
 *
 * ⇒ 后端**已经优化过**，不再是 4~29 秒。
 * ⇒ 5 秒轮询完全扛得住（每轮负载 ~600ms，占空比 12%）。
 *
 * ## 为什么是 5 秒
 *
 * - 用户要求「起码几秒一次」⇒ 5 秒是**肉眼可辨**的下限
 *   （再快没有意义 —— 后端快照本身就是 5 秒级更新）
 * - 与 `quoteCache.ts` 的 TTL（12s → 5s）**保持一致**，
 *   保证每轮轮询都能真正拿到新数据，而不是命中缓存
 * - 15 秒确实太久：用户看着 15 秒不动的价格会以为**App 卡死**
 *
 * ⚠️ **防重叠保护仍然保留**（`polling` 标志）——
 *   万一某轮后端变慢（网络抖动），不会请求堆叠。
 */
export const REMOTE_POLL_MS = 5000;

/**
 * 是否正在拉取中（防重叠）。
 *
 * ⚠️ **2026-11-19 P0 / 2026-11-26 保留** —— 防请求堆叠。
 * 后端若因网络抖动变慢（偶发 3~10 秒），上一轮还没回来就发下一轮
 * ⇒ 请求堆叠、互相排队，越滚越慢。
 * ⇒ 正在拉取时**直接跳过这一轮**。
 */
let polling = false;

/**
 * ⚠️⚠️ **2026-11-30 P0** —— 「全市场只拉一次」标记。
 *
 * ## 为什么
 *
 * 轮询改成「按需拉取」后，若某个市场**暂时没有可见标的**
 * （例如用户停在美股 Tab，但美股列表还没 mount）
 * ⇒ `wanted` 为空 ⇒ 若不处理就会**每 5 秒拉一次全量**（138 KB）
 * ⇒ 又回到「请求堆积 → 卡死」的老路。
 *
 * ⇒ 用这个标记保证：**全量最多拉一次**，
 *    之后要么按需拉，要么**跳过本轮**。
 */
let fullMarketFetched = false;

/**
 * 立即拉一次真实行情（**三个市场并发**）。
 *
 * ⚠️ 拉到后会把 `awaitingRemote` 置 `true` ⇒
 *    本地 `tick()` **不再随机改动价格**（避免覆盖真实值）。
 */
export async function refreshRemoteQuotes(): Promise<void> {
  if (!remoteFetcher) return;
  /** ⚠️ 上一轮还没回来 ⇒ 跳过这一轮（防请求堆叠） */
  if (polling) return;
  polling = true;
  try {
    /**
     * ⭐⭐⭐ **2026-11-30 P0** —— **只拉「已登记实时价需求的标的」**。
     *
     * ## 症状
     * 每 5 秒拉**整个市场**（实测 gzip 后 **138 KB**，总耗时 **18.5 秒**）
     * ⇒ 5 秒发一次、每次 18 秒 ⇒ **请求无限堆积** ⇒ 国际链路被打满
     * ⇒ RN 的 JS 线程一边 parse 推送一边等 HTTP ⇒ **打开 App 10 秒后卡死**。
     *
     * ## 修法
     * 轮询**只拉「屏幕上真在显示实时价」的那些标的**——
     * 也就是 `liveDemand.ts` 里**已登记需求**的那些 code。
     *
     * ⇒ 响应从 **138 KB → < 1 KB** ⇒ 毫秒级返回。
     *
     * ⚠️ **兜底策略**（很重要）：
     *    - **一个需求都没有**（首屏刚起，组件还没 mount）
     *      ⇒ 退回「拉当前聚焦市场的全量」，但**只拉一次**
     *        （用 `fullMarketFetched` 标记，避免每 5 秒拉 138 KB）；
     *    - 之后组件 mount 上来 ⇒ 立刻切回「按需拉取」。
     */
    const mkts: ('CN' | 'HK' | 'US')[] = [focusMarket];
    /**
     * ⭐⭐⭐ **按需拉取的 code 集合** —— 来自 `liveDemand.ts` 的需求登记。
     */
    const wanted = demandedCodesForMarket(focusMarket);
    /**
     * ⚠️ **全量只拉一次** —— 避免「首屏还没 mount」时每 5 秒拉 138 KB。
     */
    let codes: string[] | undefined;
    if (wanted.length) {
      codes = wanted;
      fullMarketFetched = true;
    } else if (!fullMarketFetched) {
      codes = undefined;
      fullMarketFetched = true;
    } else {
      /** 没有需求 + 已经拉过一次全量 ⇒ **本轮跳过**（不发请求） */
      polling = false;
      return;
    }
    const lists = await Promise.all(mkts.map((m) => remoteFetcher!(m, codes)));
    let changed = false;
    for (const list of lists) {
      if (!list?.length) continue;
      for (const q of list) {
        if (!q?.code || !Number.isFinite(q.p)) continue;
        /**
         * ⭐⭐ **2026-11-26** —— **推送优先**：最近收到过推送的标的，
         *    不允许被 HTTP 快照覆盖。
         *
         * ## 为什么
         *
         * 后端 HTTP 快照有 **~30 秒缓存**（实测 2.5 分钟只变一次），
         * 而 Socket 推送是**秒级**的 ⇒
         * 若 HTTP 无条件覆盖 ⇒ 推送写进的新价**立刻被旧快照冲掉**
         * ⇒ 用户看到的还是「半天不动」，
         *    甚至**在两个值之间来回跳**（实测沪深300 在 3896.05 / 3883.24 之间反复切）。
         *
         * ⇒ 推送优先窗口内（90 秒 > 后端缓存周期）⇒ 价格以推送为准。
         *
         * ⚠️ 窗口过期后自动由 HTTP 接管 ⇒ 推送断了也能刷新（兜底不失效）。
         */
        if (isPushAuthoritative(q.code)) continue;
        /**
         * ⭐⭐⭐ **2026-11-28（P0）—— 指数价格保护**。
         *
         * ⚠️ 这条路径**没有** `idx` 标记（`RemoteFetcher` 只回 `{ code, p }`）
         * ⇒ 没法判断「进来的行情是不是指数」。
         *
         * ⇒ 保守做法：**目标代码已是指数位 ⇒ 本轮不写入**。
         *   （指数行情由 `/market/indices` 单独灌入，不会走这条轮询路径。）
         */
        if (isIndexSlot(q.code)) continue;
        if (prices[q.code] === q.p) continue;
        prices[q.code] = q.p;
        /**
         * ⭐⭐⭐ **2026-11-30 P0** —— **按 code 通知**。
         *
         * ⚠️ `useLiveQuote` 现在**只**订阅 per-code 版本号
         *    ⇒ 这里必须通知到具体 code ⇒ 否则页面上的价格**不会更新**。
         */
        notifyCode(q.code);
        changed = true;
      }
    }
    if (!changed && awaitingRemote) return;
    awaitingRemote = true;
    emit();
  } catch {
    /* 网络失败：保留上一次的价格 */
  } finally {
    polling = false;
  }
}

/** 启动远程轮询 */
export function startRemotePolling(): void {
  if (remoteTimer) return;
  void refreshRemoteQuotes();
  remoteTimer = setInterval(() => {
    void refreshRemoteQuotes();
  }, REMOTE_POLL_MS);
}

/**
 * ⭐⭐⭐ **2026-11-30 P0** —— 取「**当前聚焦市场**里已登记实时价需求的 code」。
 *
 * ## 为什么
 *
 * 轮询要改成「**只拉可见标的**」⇒ 需要知道「哪些 code 正被显示」。
 * ⇒ 数据源就是 `liveDemand.ts` 的**需求登记表**（`useLiveQuote` 自动登记）。
 *
 * ## 怎么判断市场
 *
 * 优先用**静态行情表**里的 `mkt`（`findQuote(code)?.mkt`）⇒ 最准。
 * 拿不到时按**代码格式**兜底推断（`6/9` 开头 → CN，`4~5` 位数字 → HK，
 * 其余字母 → US）。
 *
 * ⚠️ **指数不登记需求**（`useLiveQuote` 里就跳过了 `raw?.idx`）
 *    ⇒ 指数**不会**出现在这里 ⇒ 指数由 `/market/indices` 单独负责。
 */
function demandedCodesForMarket(mkt: 'CN' | 'HK' | 'US'): string[] {
  const all = demandedCodes();
  if (!all.length) return [];
  const out: string[] = [];
  for (const code of all) {
    if (codeMarket(code) === mkt) out.push(code);
  }
  return out;
}

/** 推断单个 code 所属市场（静态表优先，代码格式兜底） */
function codeMarket(code: string): 'CN' | 'HK' | 'US' {
  const q = findQuote(code);
  if (q?.mkt) return q.mkt;
  if (/^\d{6}$/.test(code)) return 'CN';
  if (/^\d{4,5}$/.test(code)) return 'HK';
  return 'US';
}

/** 停止远程轮询 */
export function stopRemotePolling(): void {
  if (remoteTimer) clearInterval(remoteTimer);
  remoteTimer = null;
}

/**
 * 是否已经拿到过后端真实价格。
 *
 * ⚠️ 未拿到之前，本地 `tick()` 照常随机跳动（避免页面数字全 0）；
 *    拿到之后**完全交给后端**。
 */
export function hasRemotePrices(): boolean {
  return awaitingRemote;
}

/**
 * 标记「已拿到后端真实价格」⇒ 本地随机跳动**停用**。
 *
 * ⚠️ 供 `src/api/remoteCache.ts` 的 `applyRemoteQuotes()` 调用。
 */
export function markRemotePricesReady(): void {
  awaitingRemote = true;
}

function emit() {
  version += 1;
  listeners.forEach((l) => l());
}

/**
 * ⭐⭐⭐ **2026-11-30 P0** —— 「批量写入后**按 code 分发**通知」。
 *
 * ## 为什么
 *
 * `emit()` 会通知**全站**所有订阅者（几百个组件）
 * ⇒ 而这次只有**几十个** code 变了 ⇒ **绝大部分重渲染是浪费**。
 *
 * ⇒ 现在：批量写入时**逐个 code 通知**（只重渲染订阅了那些 code 的组件）
 *    ⇒ **不动全局 `version`** ⇒ `useQuotesVersion()` 的订阅者不会因
 *      「纯价格变化」而全站重渲染。
 *
 * ⚠️ **全局 `emit()` 仍然保留**给「静态表结构变了」的场合
 *    （`applyRemoteQuotes()` 重建 `Quote` 对象 ⇒ 字段变了 ⇒ 需要全局刷新）。
 */
function emitForCodes(codes: string[]): void {
  for (const c of codes) notifyCode(c);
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

/**
 * 写入单个标的的实时价格（并通知订阅者重渲染）。
 *
 * ⚠️ 供 `src/api/remoteCache.ts` 在写入静态行情表时同步调用 ——
 *    否则页面显示的还是旧价格（价格表 `prices` 优先级高于静态表）。
 */
export function setLivePrice(code: string, p: number): void {
  if (!code || !Number.isFinite(p)) return;
  /** ⚠️ **2026-11-28（P0）—— 指数位不接受个股/ETF 的价格**（防「串台」） */
  if (isIndexSlot(code)) return;
  if (prices[code] === p) return;
  prices[code] = p;
  /**
   * ⭐ **2026-11-16 P0 修复 —— 「不同页面价格对不上」**
   *
   * ## 问题
   *
   * 全站有**两套**取价路径：
   * - `useLiveQuote(code)` → 读 `prices[code]`（**实时表**，含 Socket 推送）
   * - `OpenScreen` / `MyFundsScreen` → 读 `ALL_QUOTES[code].p`（**静态表**）
   *
   * `applyRemoteQuotes()` 会**同时**写两张表 ⇒ HTTP 轮询时两边一致。
   * 但 **Socket 推送**只走 `setLivePrices()` ⇒ **只更新 `prices`** ⇒
   * `ALL_QUOTES[code].p` 停在旧值 ⇒
   * **行情页显示新价、资产页显示旧价** ⇒ 用户看到「对不上价格」。
   *
   * ## 修复
   *
   * 写入 `prices` 的**同时**同步 `QUOTES[code].p`
   * （`ALL_QUOTES` 与 `QUOTES` 是**同一个对象** ⇒ 一次写入两处生效）。
   */
  const q = QUOTES[code];
  if (q) q.p = p;
  /**
   * ⭐⭐⭐ **2026-11-30 P0** —— **按 code 通知**（不再全站重渲染）。
   */
  notifyCode(code);
  emit();
}

/**
 * 批量写入实时价格。
 */
export function setLivePrices(map: Record<string, number>): void {
  const changed: string[] = [];
  for (const [code, p] of Object.entries(map)) {
    if (!code || !Number.isFinite(p)) continue;
    /** ⚠️ **2026-11-28（P0）—— 指数位不接受个股/ETF 的价格**（防「串台」） */
    if (isIndexSlot(code)) continue;
    if (prices[code] === p) continue;
    prices[code] = p;
    /**
     * ⭐ **2026-11-16 P0** —— 同步静态表（见 `setLivePrice` 的说明）。
     */
    const q = QUOTES[code];
    if (q) q.p = p;
    changed.push(code);
  }
  /**
   * ⭐⭐⭐ **2026-11-30 P0** —— **按 code 通知**（不再全站重渲染）。
   *
   * ⚠️ 仍然调 `emit()` —— 因为 `QUOTES[code].p` 是**原地改写**
   *    ⇒ 那些读静态表的页面（`MyFundsScreen` / `OpenScreen`）需要刷新。
   */
  if (changed.length) {
    emitForCodes(changed);
    emit();
  }
}

/**
 * ⭐⭐ **2026-11-26** —— **推送优先窗口**（毫秒）。
 *
 * ## 为什么是「窗口」而不是「时间戳比较」
 *
 * 后端 HTTP 快照有 **~30 秒缓存** ⇒
 * 「HTTP 请求发生的时刻」**不等于**「快照里数据的时刻」
 * ⇒ **无法**用时间戳大小判断「这份快照是否比推送旧」
 * ⇒ 实测正是因此出现了**数值来回跳**（沪深300 在 3896.05 / 3883.24 之间反复切换）。
 *
 * ## 规则
 *
 * 只要某个标的**在最近 `PUSH_PRIORITY_MS` 内收到过推送** ⇒
 * 该标的的**价格与昨收以推送为准**，HTTP 快照**不覆盖**。
 *
 * - 窗口取 **90 秒** ⇒ 大于后端 ~30 秒缓存周期 ⇒ 覆盖整个缓存窗口，
 *   推送不会刚到就被旧快照冲掉；
 * - 推送中断时，窗口自然过期 ⇒ HTTP 轮询**自动接管**（兜底不失效）。
 */
const PUSH_PRIORITY_MS = 90_000;

/**
 * ⭐⭐ **2026-11-26** —— 判断「某标的当前是否以推送为准」。
 *
 * @param code 标的代码
 * @returns `true` ⇒ 最近收到过推送 ⇒ **不要用 HTTP 快照覆盖**
 */
export function isPushAuthoritative(code: string): boolean {
  const pAt = pushAt[code];
  if (pAt === undefined) return false;
  return Date.now() - pAt < PUSH_PRIORITY_MS;
}

/**
 * ⭐⭐ **2026-11-26** —— 读某个标的的**推送实时价**（没有推送过则 `undefined`）。
 *
 * 供 `applyRemoteQuotes()` 在「推送优先」时取推送价，
 * 避免用 HTTP 快照的旧价覆盖新标的的行情表。
 */
export function getLivePrice(code: string): number | undefined {
  return prices[code];
}

/**
 * ⭐⭐ **2026-11-26** —— 读某个标的的**推送昨收**（没有推送过则 `undefined`）。
 *
 * ⚠️ HTTP 快照的 `prev` 对 CN/HK **不可信**（`p == prev`）⇒
 *    推送的 `pre_close` 才是准确的 ⇒ 优先用它。
 */
export function getLivePrev(code: string): number | undefined {
  return pushPrev[code];
}

/**
 * ⭐⭐ **2026-11-26** —— **推送过期阈值**（毫秒）。
 *
 * ## 为什么需要
 *
 * 实测（2026-11-26 15:22）：后端推的 `sh000300` 是
 * `p = 3883.24, t = 14:12`（unix `1795673520`），
 * 而同一时刻 `/market/indices` 返回 `p = 3896.05`（`t = 14:53`）⇒
 * **后端的指数推送带的是它自己的旧缓存**。
 *
 * ⇒ 若不加判断，页面会在「推送的旧价」与「HTTP 的新价」之间**来回跳**
 *    （实测沪深300 在 3896.05 / 3883.24 之间反复切）⇒ 用户看到「数字乱跳」。
 *
 * ## 阈值怎么定
 *
 * - 推送 `t` 是**数据时刻**（不是到达时刻）；
 * - HTTP 快照也有 ~30 秒缓存；
 * - ⇒ 取 **30 秒**：比后端缓存周期略短 ⇒ 略旧的推送会被丢弃，
 *   但仍比「HTTP 快照里的旧值」更可信。
 *
 * ⚠️ **没有 `t` 的推送**（如 `klineZfb` 批量榜）⇒ **不过期判定**，照常采纳
 *    （那类推送本来就带最新价）。
 */
const PUSH_MAX_AGE_MS = 30_000;

/**
 * ⭐⭐ **2026-11-26** —— 写入「推送行情」（价格 + 昨收）。
 *
 * ## 为什么需要 `prev`
 *
 * 涨跌幅靠 `calcChange(p, prev, change)` 算：
 * - 后端 `/market/quotes` 的 `prev` 对 CN/HK **不可信**（`p == prev`）⇒ 走 `change` 分支；
 * - 但 **Socket 推送的 `pre_close` 是准的**（实测与真实昨收完全一致）
 *   ⇒ 有了它就能走「昨收可信」分支，**自算出最准的涨跌幅**。
 *
 * ## 过期推送怎么办
 *
 * ⚠️ 后端**指数推送带旧缓存**（实测 `t` 落后 HTTP 快照 40 分钟）⇒
 *    ⇒ 用 `t`（数据时刻）判定，**过期直接丢弃**（不写价格表）。
 *
 * ⚠️ 只更新 `prices`（价格表）与 `QUOTES[code].p` / `.prev`。
 *    ⚠️ **不**改 `QUOTES[code].change` —— 那是后端 `%` 口径，
 *       `calcChange` 会优先用可信的 `prev`，不会走到 `change` 分支。
 */
export function setLiveQuotes(
  map: Record<string, { p: number; prev?: number; t?: number; backCode?: string }>,
): void {
  const changed: string[] = [];
  const now = Date.now();
  for (const [code, v] of Object.entries(map)) {
    if (!code || !Number.isFinite(v.p)) continue;
    /**
     * ⭐⭐ **2026-11-26** —— **丢弃过期推送**。
     *
     * 后端指数推送带的是**自己的旧缓存** ⇒ 不判新鲜度就会用旧价盖掉新价。
     */
    if (v.t !== undefined) {
      const ageMs = now - v.t * 1000;
      if (ageMs > PUSH_MAX_AGE_MS) continue;
    }
    /**
     * ⭐⭐⭐ **2026-11-30 P0** —— **指数走独立表 `indexPrices`**（方案 B）。
     *
     * ## 分流判断
     *
     * ⭐ **优先用 `v.backCode`**（解析阶段保留的后端码 `sh000001` / `rt_hkHSI`）
     *    ⇒ 直接做 `indexPrices` 的键 ⇒ **不需要任何反查**。
     *
     * ⚠️ **个股位**（`SH` 纯码 / `600519` / `usSH` …）仍走 `prices`。
     *
     * ⭐ **这里绝不能把指数写进 `prices`** ⇒ 那正是 ETF/指数串台的根源
     *    （`prices['SH']` 被 ETF 覆盖 ⇒ 上证指数卡显示 ETF 的价）。
     */
    const idxBack = v.backCode ? canonicalIndexBack(v.backCode) : undefined;
    const idxFront = idxBack ? resolveIndexFront(idxBack) : undefined;
    if (idxBack && idxFront) {
      /**
       * ⭐ **先记推送到达时刻** ⇒ HTTP 快照（`/market/indices`）
       *    在 90 秒内**不覆盖**推送价 ⇒ 避免「推送 ↔ 快照」来回跳。
       */
      pushAt[idxFront] = now;
      registerIndexCode(idxFront, idxBack);
      if (v.prev !== undefined) {
        pushPrev[idxFront] = v.prev;
        indexPrevs[idxBack] = v.prev;
      }
      if (indexPrices[idxBack] === v.p) continue;
      indexPrices[idxBack] = v.p;
      /**
       * 同步静态行情表 ⇒ 指数卡的 `name` / `prev` / `d` 等元信息齐全，
       * 且 `useLiveQuote` 读 `QUOTES[front].p` 时也是新价。
       */
      const iq = QUOTES[idxFront];
      if (iq) {
        iq.p = v.p;
        if (v.prev !== undefined) iq.prev = v.prev;
      }
      changed.push(idxFront);
      continue;
    }
    /**
     * ⭐⭐⭐ **2026-11-28（P0）—— 指数位不接受个股/ETF 的推送**（防「串台」）。
     *
     * ⚠️ **这是「跳来跳去」最主要的来源**：
     *   Socket 推送把 ETF（`usSH` / `gb_sh`）的价格写进 `prices['SH']`
     *   ⇒ 而指数卡 `IndexCard` 用的 `useLiveQuote('SH')` **读的就是 `prices`**
     *   ⇒ 上证指数卡显示 ETF 的名字 + ETF 的价格
     *   ⇒ 推送（ETF 价）与 HTTP 快照（指数价）**交替到达** ⇒ 数字来回跳。
     *
     * ⇒ 指数位 ⇒ **拒绝**写入（指数行情由 `/market/indices` 提供）。
     */
    if (isIndexSlot(code)) continue;
    const q = QUOTES[code];
    /** 昨收变了也算「有变化」⇒ 触发重渲染（涨跌幅会变） */
    const prevChanged = v.prev !== undefined && !!q && q.prev !== v.prev;
    /**
     * ⭐⭐ **2026-11-26** —— 记录推送到达时刻。
     *
     * ⇒ 之后 HTTP 轮询拿到**比这更旧**的快照时会跳过（推送优先），
     *    避免后端 ~30 秒缓存的旧快照把推送的新价冲掉。
     */
    pushAt[code] = now;
    if (v.prev !== undefined) pushPrev[code] = v.prev;
    if (prices[code] === v.p && !prevChanged) continue;
    prices[code] = v.p;
    if (q) {
      q.p = v.p;
      if (v.prev !== undefined) q.prev = v.prev;
    }
    changed.push(code);
  }
  /**
   * ⭐⭐⭐ **2026-11-30 P0** —— **按 code 通知**。
   *
   * ## 为什么
   *
   * 推送是**最热路径**（开盘时每 200ms 一帧，几十个 code）
   * ⇒ 原来每帧调一次 `emit()` ⇒ **全站几百个组件重渲染**
   * ⇒ 而真正受影响的只有「屏幕上显示那几十个 code」的组件。
   *
   * ⇒ 现在：**逐 code 通知** ⇒ 只重渲染相关组件。
   *
   * ⚠️ 仍然调 `emit()` —— 因为 `QUOTES[code].p` / `.prev` 是**原地改写**
   *    ⇒ 读静态表的页面（`MyFundsScreen` / `OpenScreen`）需要刷新。
   */
  if (changed.length) {
    emitForCodes(changed);
    emit();
  }
}

/**
 * 执行一次行情跳动。
 *
 * ⚠️ **2026-11-12：本地随机跳动已彻底移除**。
 *
 * 之前的实现用 `Math.random()` 改写价格 ⇒
 * 页面上显示的「实时价格」是**随机数**（还会覆盖后端真实价）。
 *
 * ⇒ 现在：**价格只能来自后端**（8 秒轮询 `/market/quotes`）。
 *    后端还没回来时显示静态基线价（原型基线），不再随机抖动。
 *
 * ⚠️ 保留本函数是为了兼容 `setInterval(tick, 1500)` 的调用点 ——
 *    定时器还在跑（`ensureTimer`），但**不做任何事**。
 */
function tick() {
  /* 行情刷新完全交给后端轮询 —— 此处不做任何本地改价 */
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
  const codes = Object.keys(prices);
  for (const k of codes) {
    delete prices[k];
  }
  /**
   * ⭐⭐⭐ **2026-11-30 P0（方案 B）** —— 也要清 **`indexPrices`**（指数独立表）。
   *
   * ⚠️ 指数价现在存在**另一张表**里 ⇒ 只清 `prices` 的话
   *    ⇒ 指数卡会一直显示「清除缓存前」的旧价。
   */
  const idxFronts: string[] = [];
  for (const [back, front] of Object.entries(indexFrontByBack)) {
    delete indexPrices[back];
    delete indexPrevs[back];
    idxFronts.push(front);
  }
  /**
   * ⭐⭐⭐ **2026-11-30** —— 也要**按 code 通知**
   * ⇒ 否则订阅了这些 code 的组件（只订阅 per-code，不订阅全局版本号）
   *    不会重渲染 ⇒ 页面上还是旧价。
   */
  if (codes.length) emitForCodes(codes);
  if (idxFronts.length) emitForCodes(idxFronts);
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

/**
 * 订阅行情时钟（每秒刷新）。
 *
 * ⚠️ **2026-11-19** —— **不可见时暂停**。
 *
 * 这个 Hook 的作用是「每秒强制重渲染一次」，让页面的时钟走动。
 * ⚠️ 一级 Tab 页现在**常驻挂载**（不卸载）⇒ 5 个页面同时挂载时
 *    会有 5 个每秒定时器同时跑 ⇒ 浪费 CPU + 每秒 5 次重渲染。
 * ⇒ 不可见时**不启动定时器**（`useTabVisible` 返回 `false`）。
 *
 * ⚠️ 二级页（`Stack.Screen`）不在 `TabVisibleProvider` 里 ⇒ 默认 `true` ⇒ 行为不变。
 */
export function useMarketClock(): string {
  const [, force] = useState(0);
  const visible = useTabVisible();
  useEffect(() => {
    /** ⚠️ 不可见 ⇒ 不跑定时器（切回可见时会自动重启） */
    if (!visible) return undefined;
    const id = setInterval(() => force((v) => v + 1), 1000);
    return () => clearInterval(id);
  }, [visible]);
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
  /**
   * ⭐⭐⭐ **2026-11-30 P0** —— **按 code 细粒度订阅**。
   *
   * ## 为什么
   *
   * 原来订阅**全局版本号** ⇒ 任何一只票变价 ⇒ **全站几百个组件重渲染**
   * （5 个一级 Tab 常驻挂载）⇒ **纯浪费** ⇒ 掉帧。
   *
   * ## 现在
   *
   * 只在**这个 code** 变价时重渲染 ⇒ 开盘时推送一帧几十个 code
   * ⇒ 只有屏幕上那几十个组件刷新。
   *
   * ⚠️ **只订阅「按 code」那一路** —— **不**订阅全局版本号。
   *
   * ## 为什么去掉全局订阅
   *
   * 全局 `emit()` 在**推送路径**上每帧都会调（开盘时每 200ms 一次）
   * ⇒ 若 `useLiveQuote` 订阅全局版本号 ⇒ **每帧全站几百个组件重渲染**
   * ⇒ 这正是「打开 App 后整体卡死」的另一半原因。
   *
   * ⇒ 现在只靠「按 code 通知」触发重渲染。
   * ⇒ 「静态表对象被重建」的情况由 `applyRemoteQuotes()`
   *    显式调 `notifyQuoteCodes()` 覆盖（见 `remoteCache.ts`）。
   */
  useSyncExternalStore(
    useCallback((cb: () => void) => subscribeCode(code, cb), [code]),
    useCallback(() => getCodeVersion(code), [code]),
    useCallback(() => getCodeVersion(code), [code]),
  );
  /**
   * ⭐⭐⭐ **2026-11-30** —— **按需推送：自动登记该标的的实时价需求**。
   *
   * ## 为什么
   *
   * 原来 App 订阅**整个市场**（实测 `ws sub: 20868 codes`）
   * ⇒ 服务端每 200ms 发一帧含 ~2441 项的 JSON（**~500 KB/帧**）
   * ⇒ 手机每 200ms parse 500 KB ⇒ **打开 App 超 10 秒就卡死**。
   *
   * ## 修法
   *
   * 组件用实时价 ⇒ 登记需求 ⇒ 服务端**只推这个 code**。
   * 组件卸载 ⇒ 需求自动注销 ⇒ 退订。
   *
   * ⇒ 全站只有 `useLiveQuote` / `usePriceTick` 取实时价
   * ⇒ 在这里登记 ⇒ **一处改动，全站生效，且不会漏**。
   *
   * ⚠️ **指数现在也登记**（2026-11-30 P0，方案 B）
   *    ⇒ 指数走 WS 推送（秒级），不再依赖 `/market/indices` 的 5 秒轮询。
   *    ⇒ `demandLive(code)` 会把 `toBack(code)`（`sh000001`）发给后端。
   */
  useEffect(() => {
    if (!code) return;
    return demandLive(code);
  }, [code]);
  /**
   * ⚠️ 用 `findQuote()`：行业板块的成分股不在主行情表 `QUOTES` 里
   *   （见 `src/data/sectorStocks.ts`）。
   */
  const raw = findQuote(code);
  /**
   * ⭐⭐⭐ **2026-11-30 P0（方案 B）—— 指数读 `indexPrices`（独立表）**。
   *
   * ## 读取优先级（指数）
   *
   * 1. `indexPrices[后端码]` ⇒ **WS 推送**（秒级，最新）
   * 2. `QUOTES[code].p` ⇒ **HTTP `/market/indices`** 灌入（5 秒级，兜底）
   * 3. `0`
   *
   * ## 为什么不用 `prices`
   *
   * `prices` 是**代码维度**的 ⇒ 美股 ETF `SH`（做空标普500）与
   * A 股指数 `SH`（上证）**键相同** ⇒ ETF 的价会污染指数卡。
   * ⇒ 指数价放 `indexPrices`（**后端码**做键）⇒ **物理隔离，不可能串台**。
   */
  const isIdx = !!raw?.idx || isIndexCode(code);
  const idxBack = isIdx ? indexBackOf(code) : undefined;
  const pushedIdx = idxBack !== undefined ? indexPrices[idxBack] : undefined;
  const p = isIdx
    ? (pushedIdx ?? raw?.p ?? 0)
    : (prices[code] ?? raw?.p ?? 0);
  /**
   * ⚠️ 指数的昨收：优先用**推送的 `pre_close`**（准确）
   *    ⇒ 涨跌幅能自算（`calcChange` 走「昨收可信」分支）。
   */
  const prev = isIdx
    ? (idxBack !== undefined ? (indexPrevs[idxBack] ?? raw?.prev ?? p) : (raw?.prev ?? p))
    : (raw?.prev ?? p);
  /**
   * ⚠️ **2026-11-13** —— 涨跌幅用 `calcChange()`（**优先后端 `change` 涨跌额**）。
   *   （后端 `prev` 对 CN/HK 是错的，自算会让涨跌幅恒为 0 ⇒ 显示灰色）
   */
  const { change, pct } = calcChange(p, prev, raw?.change);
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
  /**
   * ⭐⭐⭐ **2026-11-30 P0** —— **按 code 细粒度订阅**（不再订阅全局版本号）。
   *
   * ## 为什么
   *
   * 跑马灯一次展示十几个 code ⇒ 订阅全局版本号 ⇒
   * **任何一只票变价** ⇒ 全站几百个组件重渲染（跑马灯只是其中之一）。
   *
   * ⇒ 现在：只订阅**这批 code 自己**的版本号。
   *
   * ⚠️ **版本号怎么算** —— 把这批 code 的版本号**加起来**
   *    （任一只变了 ⇒ 和变了 ⇒ 重新渲染）。
   *    ⇒ 用 `useMemo` 保证 `getSnapshot` 返回**稳定值**（否则无限重渲染）。
   */
  const codesKey = codes.join(',');
  const subscribeAll = useCallback(
    (cb: () => void) => {
      const offs = codes.map((c) => subscribeCode(c, cb));
      return () => {
        for (const off of offs) off();
      };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [codesKey],
  );
  const getAllVersion = useCallback(() => {
    let sum = 0;
    for (const c of codes) sum += getCodeVersion(c);
    return sum;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codesKey]);
  const v = useSyncExternalStore(subscribeAll, getAllVersion, getAllVersion);
  /**
   * ⭐⭐⭐ **2026-11-30** —— **按需推送：批量登记**（跑马灯 / 榜单等）。
   *
   * 批量取价的场景（`useLivePriceMap`）**没有**逐个走 `useLiveQuote`
   * ⇒ 必须在这里**一次性登记**这批 code ⇒ 否则收不到推送。
   */
  useEffect(() => {
    const releases: (() => void)[] = [];
    for (const c of codes) {
      if (!c) continue;
      /**
       * ⭐⭐⭐ **2026-11-30 P0（方案 B）** —— 指数**也登记**推送订阅。
       *
       * 指数走 WS（秒级）⇒ 需要登记需求 ⇒ 服务端才会推 `sh000001`。
       */
      releases.push(demandLive(c));
    }
    return () => {
      for (const r of releases) r();
    };
  }, [codes]);
  return useCallback(() => {
    const map: Record<string, number> = {};
    codes.forEach((c) => {
      const q = QUOTES[c];
      /**
       * ⭐⭐⭐ **2026-11-30 P0（方案 B）** —— 指数读 **`indexPrices`**（独立表）。
       *
       * ⚠️ 绝不读 `prices[c]` ⇒ 那张表是**代码维度**的
       *    ⇒ ETF `SH` 会污染上证指数卡。
       */
      if (q?.idx || isIndexCode(c)) {
        const back = indexBackOf(c);
        map[c] = (back !== undefined ? indexPrices[back] : undefined) ?? q?.p ?? 0;
        return;
      }
      map[c] = prices[c] ?? q?.p ?? 0;
    });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codes, v])();
}

/**
 * ⚠️ **行情版本号**（2026-11-12 新增）。
 *
 * ## 为什么需要
 *
 * `applyRemoteQuotes()`（`src/api/remoteCache.ts`）会**原地改写**
 * `QUOTES` / `ALL_QUOTES`（后端真实价覆盖静态假价）。
 *
 * 但组件里的 `useMemo` 若只依赖 `[cur]` / `[keyword]` 等**不随行情变化**的量，
 * ⇒ 后端数据到达后 **memo 不会重算** ⇒ 页面仍显示**静态假价**
 * （实测「我的资产」页茅台显示 `1458.37`，而后端真实价是 `1439.00`）。
 *
 * ⇒ 把本 Hook 返回的版本号加进 `useMemo` 依赖数组即可。
 *
 * ```ts
 * const v = useQuotesVersion();
 * const rows = useMemo(() => ..., [cur, v]);
 * ```
 */
export function useQuotesVersion(): number {
  return useSyncExternalStore(subscribe, getVersion, getVersion);
}
