/**
 * API 基础配置
 *
 * ## 后端地址
 *
 * 后端正式地址：`https://api.oqmpgz.cn`（HTTPS 域名）
 *
 * - **Web / 浏览器调试**（`npx expo start --web`）→ 直连后端域名（跨域由后端 CORS 处理）。
 * - **真机 / 模拟器** → 同一域名直连。
 */

/** 后端根地址（不含 `/v1`，后端路由直接挂在根上） */
export const API_BASE = 'https://api.oqmpgz.cn';

/**
 * ⚠️ **备用地址 —— 已停用（2026-11-13）**
 *
 * 背景：旧文档 `1111.html` 标注的 `195.75.129.77` 是**废弃旧机**（地址本身打错了），
 *   实测 TCP 89 **100% 不可达**（12s 超时）。
 *
 * ⚠️ **为什么必须停用**（不是「留着也无害」）：
 *   前端原来有「探活 + 多地址回退」机制 ——
 *   主地址探活超时（3s）⇒ 把主地址拉进 `failedBases`
 *   ⇒ 后续请求回退到 `195.75.129.77` ⇒ **必然打不通** ⇒ 全站「网络异常」。
 *   ⇒ 这正是 APK 上「注册/登录一直网络异常」的根因之一。
 *
 * ⇒ 现在：**只有一个地址**，不做探活、不做回退
 *   （网络层失败直接抛错，让用户看到真实原因，而不是被回退机制带到黑洞）。
 *
 * ⚠️ 若将来要恢复备用地址，**务必先确认该地址真实可达**。
 */
export const API_BASE_FALLBACK = '';

/**
 * ⚠️ **Socket 网关地址**（2026-11-17）。
 *
 * 新域名 `api.oqmpgz.cn` 上暴露了 Socket 网关：`wss://api.oqmpgz.cn:2348/api`。
 * ⇒ API_BASE 已是 https ⇒ Socket 必须走 `wss://`（否则浏览器按混合内容拦截）。
 */
export const SOCKET_HOST = 'api.oqmpgz.cn';

/**
 * ⚠️ **APK 下载地址兜底**（2026-11-16）。
 *
 * 背景：后端 `GET /app/info` 的 `updateUrl` 是**假域名**
 *   `https://cdn.hst.com/app/hst-7.8.0.apk`
 *   （DNS 解析到 `211.162.78.10`，但连接**超时** ⇒ 下载必然失败）。
 *   而 APK 实体文件实际在服务器 `public/app/hstapp.apk`（端口 88 = 站点，89 = API 同源）。
 *
 * ⇒ 后端不改 `updateUrl` 时，前端用这个真实地址兜底。
 *   （后端改成真实地址后，本常量不会被用到，自动失效。）
 */
export const APK_DOWNLOAD_URL = 'https://api.oqmpgz.cn/app/hstapp.apk';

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
