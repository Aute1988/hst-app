/**
 * ⚠️ **后端错误文案 → 用户文案**（2026-11-16）
 *
 * ## 为什么需要这一层
 *
 * 后端返回的 `message` 有两类：
 *
 * ① **业务文案**（用户看得懂、也看得懂才行）
 *    例：`验证码错误或已过期`、`可用资金不足`、`请先完成开户`
 *    ⇒ 直接展示即可。
 *
 * ② **后端内部术语 / 调试信息**（用户看不懂，还会以为是 App 坏了）
 *    例：
 *    - `未登录 / token 失效` ⇒ 用户不知道什么是 token，只会觉得「App 出 bug 了」；
 *    - `SQLSTATE[22001]: String data, right truncated: 1406 Data too long for column 'update_time'`
 *      ⇒ 数据库内部错误直接甩到手机上；
 *    - `method not exist:think\db\Query->smrzInfo` / `Declaration of app\api\model\UserSmrz::has(...)`
 *      ⇒ PHP 源码级报错，用户完全无法理解；
 *    - `该接口仅在测试环境开放` ⇒ 后端环境配置泄漏。
 *
 * ⇒ 本模块把 ① 直接透传，把 ② 统一翻译成用户能理解的话。
 *   **原始文案不会被丢弃** —— 保留在 `ApiError.rawMessage` 里供排查问题。
 *
 * ## 为什么不放在 client.ts 里
 *
 * Socket 的 RPC 响应体与 HTTP 同构（`{ code, message, data }`），
 * 也会把后端 message 往外抛 ⇒ 两处都要用同一套规则 ⇒ 抽到独立模块。
 */

/** 用户文案兜底 */
const GENERIC = '服务暂时不可用，请稍后重试';

/**
 * ⚠️ **后端调试信息特征** —— 命中任意一条就说明这是开发者信息，不能给用户看。
 *
 * 覆盖实测到的全部形态（`docs/后端接口缺陷清单-E2E实测-2026-11-13.md`）：
 * - `SQLSTATE[22001]: String data, right truncated: 1406 Data too long for column 'update_time'`
 * - `SQLSTATE[22003]: Numeric value out of range: 1264 Out of range value for column 'fx_time'`
 * - `method not exist:think\db\Query->smrzInfo`
 * - `Declaration of app\api\model\UserSmrz::has(int $userId): bool must be compatible with ...`
 * - `think-orm/src/db/Builder.php line 83`
 */
const DEV_NOISE_RE =
  /SQLSTATE|method not exist|Declaration of|must be compatible with|Stack trace|StackTrace|think\\|think-orm|\.php on line|\bat \/[a-z]/i;

/**
 * 后端环境信息泄漏特征 —— 「该接口仅在测试环境开放」之类。
 */
const ENV_LEAK_RE = /仅在测试环境开放|测试环境|生产环境未开放/;

/**
 * ⚠️ **已知的后端内部术语 → 用户文案**。
 *
 * 这些文案本身不是调试输出，但含有用户看不懂的实现细节
 * （「钱包」「refreshToken」「风测」「openStep」…）⇒ 翻译成口语。
 *
 * ⚠️ 键必须是**后端原文**，匹配用 `includes`（后端文案可能带前后缀）。
 */
const KNOWN_TECHNICAL: [RegExp, string][] = [
  [/余额钱包未初始化|源币种钱包未初始化/, '账户资金异常，请联系客服'],
  [/refreshToken\s*无效/, '请先登录'],
  [/token\s*失效|token无效/, '请先登录'],
  [/风测未通过|未完成风险测评/, '请先完成风险测评'],
  [/未完成实名/, '请先提交实名认证资料'],
  [/请先完成开户|未开户/, '请先完成开户'],
  [/可用资金不足/, '可用资金不足'],
  [/可用持仓不足/, '可用持仓不足'],
  [/资金密码错误或未设置/, '请先设置资金密码'],
  [/非交易时间|不在交易时间/, '当前非交易时间'],
  [/该接口仅在测试环境开放/, '功能暂不可用，请稍后重试'],
  /**
   * ⚠️ **2026-11-17 用户需求** —— 删除「该股票已涨停，买入委托需后台审核」这句提示。
   * 后端在**涨停买入**时会返回这句业务文案 ⇒ 前端统一改成「委托已提交」。
   */
  [/涨停.*买入委托.*后台审核|买入委托需后台审核/, '委托已提交'],
];

/**
 * 把后端错误文案翻译成**面向用户**的文案。
 *
 * @param code     后端业务码（`40100` / `40300` / `50000` …）
 * @param raw      后端原始 message
 * @param fallback 拿不到原文时的兜底
 */
export function toUserMessage(code: number, raw: string, fallback = '请求失败'): string {
  const text = (raw ?? '').trim();

  /* ① 未登录 —— 统一成用户能懂的话（不要出现「token」这种内部术语） */
  if (code === 40100) return '请先登录';

  /* ② 没有原文 ⇒ 兜底 */
  if (!text) return fallback;

  /* ③ 后端调试信息 ⇒ 通用文案 */
  if (DEV_NOISE_RE.test(text)) return GENERIC;

  /* ④ 环境信息泄漏 ⇒ 通用文案（比「测试环境」更中性） */
  if (ENV_LEAK_RE.test(text)) return '功能暂不可用，请稍后重试';

  /* ⑤ 已知内部术语 ⇒ 翻译 */
  for (const [re, userText] of KNOWN_TECHNICAL) {
    if (re.test(text)) return userText;
  }

  /* ⑥ 其余一律视为业务文案，直接透传 */
  return text;
}

/**
 * ⚠️ **后端 PHP 异常 / SQL 错误的通用文案**。
 *
 * 用于 HTTP 返回 **HTML 错误页**（ThinkPHP 未捕获异常）的场景 ——
 * 这类响应根本没有 `code` 字段，只有 HTML。
 */
export function toUserServerError(): string {
  return GENERIC;
}
