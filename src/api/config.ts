/**
 * API 基础配置
 *
 * ## ⭐⭐ **两套后端环境**（2026-11-24 用户明确要求）
 *
 * | 叫法 | 接口地址 | 当前 |
 * |---|---|---|
 * | **第一套** | `https://api.oqmpgz.cn` | ✅ 生效中 |
 * | **第二套** | `https://api.hoor8.cn` | 备用 |
 *
 * > 用户原话：「现在分2套，第一套接口地址是 `https://api.oqmpgz.cn`，
 * > 第二套接口地址是 `https://api.hoor8.cn`……**他们的区别只有接口地址的区别**。」
 *
 * ⇒ **切环境只改本文件的 3 个常量**（`API_BASE` / `SOCKET_HOST` / `APK_DOWNLOAD_URL`），
 *   其它文件**没有硬编码域名**，不用动。
 *
 * ⚠️ 客服链接（`kfserver`）走 `GET /index/config` **从后台取**，前端不写死
 *   ⇒ **切环境时客服链接不用改**。
 *
 * ## 后端地址
 *
 * 后端正式地址：`https://api.oqmpgz.cn`（HTTPS 域名，第一套）
 *
 * ⚠️ **2026-11-23 切换** —— 从 `https://api.hoor8.cn`（第二套）改为
 *   `https://api.oqmpgz.cn`（第一套）。
 *
 * 接口文档 / 在线测试页：`https://api.oqmpgz.cn/1114.html`（后端提供的
 *   交互式 API 调试页，含全部路由、参数说明与 Socket 调试面板）。
 *
 * 实测（`Invoke-WebRequest`）：
 *   - `GET /1114.html`      → 200，text/html（接口文档页）✅
 *   - `GET /app/info`       → 200，`{"code":0,...}` ✅
 *   - `GET /market/quotes`  → 200，79 KB JSON ✅
 *
 * - **Web / 浏览器调试**（`npx expo start --web`）→ 直连（后端 CORS 已放开）。
 * - **真机 / 模拟器** → 同一域名直连。
 */

/**
 * ⭐⭐ **两套环境的地址常量**（2026-11-24）。
 *
 * 切换环境 = 换掉下面 `ACTIVE_ENV` 指向的那一套即可。
 */
export const API_ENVIRONMENTS = {
  /** 第一套 */
  primary: {
    API_BASE: 'https://api.oqmpgz.cn',
    SOCKET_HOST: 'api.oqmpgz.cn',
    APK_DOWNLOAD_URL: 'https://api.oqmpgz.cn/app/hstapp.apk',
    /**
     * 🆕 **自建行情后端**（第一套）—— 我们自己写的 Python 服务，
     *    对接 tickflow 行情数据源，自己建库、自己 5 秒刷新。
     *
     * ⚠️ `data.vbkr.app` 解析到 `191.223.214.11`（DMIT 新服务器），
     *    nginx 反代到 `api`(8000) 与 `ws`(2348)。
     */
    MARKET_API_BASE: 'https://data.vbkr.app',
    /** 行情推送 WS 主机 */
    MARKET_SOCKET_HOST: 'data.vbkr.app',
  },
  /** 第二套 */
  secondary: {
    API_BASE: 'https://api.hoor8.cn',
    SOCKET_HOST: 'api.hoor8.cn',
    APK_DOWNLOAD_URL: 'https://api.hoor8.cn/app/hstapp.apk',
    /**
     * 🆕 自建行情后端（第二套）。
     *
     * ⚠️⚠️ **2026-11-28 实测修正** —— 原来是 `https://md.hoor8.cn`，
     *   但那台服务器（119.28.140.102）**没部署我们的行情后端**，
     *   实测：
     *   ① TLS 证书 SAN 只有 `api.hoor8.cn` / `hst.hoor8.cn`
     *      ⇒ `md.hoor8.cn` **主机名不匹配** ⇒ HTTPS 握手直接失败；
     *   ② 忽略证书校验后请求 ⇒ 返回老后端的
     *      `{"code":500,"msg":"请配置模块绑定"}`（不是我们的行情接口）。
     *
     * ⇒ 我们的行情后端（TimescaleDB + Redis + 采集器 + WS 网关）
     *   **只部署在 DMIT（`data.vbkr.app`）** ⇒ 两套环境共用它。
     *   （业务接口 `API_BASE` 仍然是各套各的 —— 这才是「两套」的区别。）
     */
    MARKET_API_BASE: 'https://data.vbkr.app',
    /** 行情推送 WS 主机 */
    MARKET_SOCKET_HOST: 'data.vbkr.app',
  },
} as const;

/** 当前使用哪一套（`'primary'` = 第一套 / `'secondary'` = 第二套） */
export type ApiEnvKey = keyof typeof API_ENVIRONMENTS;

/**
 * ⭐⭐ **当前生效的环境**。
 *
 * ⚠️ 改这里就能整套切环境（用户说「切第一套」/「切第二套」时改这一行）。
 */
export const ACTIVE_ENV: ApiEnvKey = 'secondary';

/** 后端根地址（不含 `/v1`，后端路由直接挂在根上） */
export const API_BASE = API_ENVIRONMENTS[ACTIVE_ENV].API_BASE;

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
 * ⚠️ **Socket 网关地址**（随 API_BASE 一起切换）。
 *
 * `api.oqmpgz.cn:2348` 是 Socket 网关（见 `docs/后端环境变更-旧后端已关闭-2026-11-18.md`）。
 * ⇒ `SOCKET_HOST` 填域名，端口用默认 2348。
 *
 * ⚠️ API_BASE 是 https ⇒ Socket 自动走 `wss://`（`socket.ts` 里按 scheme 推导，
 *   避免浏览器按混合内容拦截）。
 */
export const SOCKET_HOST = API_ENVIRONMENTS[ACTIVE_ENV].SOCKET_HOST;

/**
 * ⚠️ **APK 下载地址兜底**（随 API_BASE 一起切换）。
 *
 * 后端 `GET /app/info` 的 `updateUrl` 仍是**假域名**
 *   `https://cdn.hst.com/app/hst-7.8.0.apk`
 *   （DNS 解析到 `211.162.78.10`，连接**超时** ⇒ 下载必然失败）。
 *
 * ⇒ 后端不改 `updateUrl` 时，前端用真实地址兜底。
 *   （后端改成真实地址后，本常量不会被用到，自动失效。）
 */
export const APK_DOWNLOAD_URL = API_ENVIRONMENTS[ACTIVE_ENV].APK_DOWNLOAD_URL;

/**
 * 🆕 **自建行情后端地址**（2026-11-27）。
 *
 * ## 为什么单独一个地址
 *
 * 我们的行情数据**不再来自老后端**，而是：
 * ```
 * 我们的 Python 后端（DMIT 191.223.214.11）
 *   ├─ 采集：tickflow WS 推送 + 5 秒 REST 轮询
 *   ├─ 建库：TimescaleDB（md_tick / md_kline）+ Redis 热层
 *   └─ 对外：/market/quotes /market/indices /market/kline
 *            /market/order-book /market/search
 * ```
 *
 * ⚠️ **老后端的其它接口（账户/交易/资金/新闻…）完全不动**
 *   ⇒ 前端只有**行情类**请求走 `MARKET_API_BASE`。
 *
 * ⚠️ **切环境仍只改 `ACTIVE_ENV` 一行** —— 两套的行情后端地址在
 *   `API_ENVIRONMENTS` 里成对维护。
 */
export const MARKET_API_BASE = API_ENVIRONMENTS[ACTIVE_ENV].MARKET_API_BASE;

/**
 * 🆕 行情推送 WS 主机（阶段 2 用 —— 前端加行情专用 WS 时启用）。
 */
export const MARKET_SOCKET_HOST = API_ENVIRONMENTS[ACTIVE_ENV].MARKET_SOCKET_HOST;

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
