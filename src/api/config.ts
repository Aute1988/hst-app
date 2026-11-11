/**
 * API 基础配置
 *
 * ## 后端地址
 *
 * 后端测试环境：`http://159.75.129.77:89`（**正式主地址**）
 *
 * - **Web / 浏览器调试**（`npx expo start --web`）→ 走 `http://localhost:89` 不可达，
 *   故**同源直连**后端 IP（浏览器会发跨域请求，由后端 CORS 处理）。
 * - **真机 / 模拟器** → 同一 IP 直连。
 *
 * ⚠️ 正式环境应改成 HTTPS 域名，此处由 `app.json` / 环境变量覆盖。
 */

/** 后端根地址（不含 `/v1`，后端路由直接挂在根上） */
export const API_BASE = 'http://159.75.129.77:89';

/**
 * ⚠️ **备用地址** —— 主地址不可达时自动回退。
 *
 * 背景（2026-11-11 实测）：
 *   - `159.75.129.77`（**正式主地址**，后端 2026-11-11 确认）**全部接口可用**
 *     （实测 133 个接口，含本次新增的 10 个，全部正常）；
 *   - `195.75.129.77`（旧文档 `1111.html` 标注的地址）**当前网络不可达**
 *     （ping 100% 丢包，TCP 89 连不上，请求约 10s 超时）。
 *
 * ⇒ 保留旧机作为回退，主地址临时故障时 App 仍可用；
 *   旧机恢复后会自动优先使用旧机（探活逻辑按 `baseCandidates()` 顺序）。
 */
export const API_BASE_FALLBACK = 'http://195.75.129.77:89';

/** 超时（毫秒） */
export const API_TIMEOUT = 15000;

/** 请求头中的鉴权字段名 */
export const AUTH_HEADER = 'Authorization';

/** Token 存储 key（与 `useAppStore` 的 persist 一致） */
export const TOKEN_KEY = 'hst.token';
export const REFRESH_TOKEN_KEY = 'hst.refreshToken';

/**
 * 后端统一响应体
 */
export interface ApiEnvelope<T> {
  code: number;
  message: string;
  data: T | null;
  requestId?: string;
}

/** 成功码 */
export const CODE_OK = 0;
/** 未登录 / token 失效 */
export const CODE_UNAUTHORIZED = 40100;

/**
 * 业务错误码 —— 与 `docs/后端接口需求文档.md` 对齐。
 */
export const ApiErr = {
  /** 参数校验失败 */
  PARAM: 40001,
  /** 未登录 / token 失效 */
  UNAUTHORIZED: 40100,
  /** 验证码错误或已过期 */
  VERIFY_CODE: 40101,
  /** 登录密码错误 */
  PASSWORD: 40102,
  /** 无权限（未开户 / 风测未通过） */
  NO_PERMISSION: 40300,
  /** 交易权限不足 */
  NO_TRADE_PERM: 40301,
  /** 资源不存在 */
  NOT_FOUND: 40400,
  /** 资金密码错误 */
  FUND_PASSWORD: 42200,
  /** 可用资金不足 */
  CASH_NOT_ENOUGH: 42201,
  /** 可用持仓不足 */
  QTY_NOT_ENOUGH: 42202,
  /** 请求过于频繁 */
  TOO_FREQUENT: 42900,
  /** 服务端异常 */
  SERVER: 50000,
} as const;

/** 行情相关：后端指数代码带市场前缀（`sh000001` / `rt_hkHSI` / `gb_$ixic`） */
export const EXCH_NAME: Record<string, string> = {
  SSE: 'SH',
  SZSE: 'SZ',
  HKEX: 'HK',
  NYSE: 'US',
  NASDAQ: 'US',
  AMEX: 'US',
};
