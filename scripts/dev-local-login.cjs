/**
 * 本地调试 —— 自动登录 + 解除「资金页未开户门禁」
 *
 * ⚠️ **只改 `.tmp-prod` 里的构建产物（`index.html`），不动 `src/` 源码、不动后端数据**
 *    ⇒ 不影响后续 APK / IPA / H5 正式打包。
 *
 * ## 解决两个问题
 *
 * ① **显示「需要登录」**
 *    后端测试账号 `cguilin818@gmail.com` 的 token 有 2 小时有效期，
 *    每次重新 export / 清缓存后都要手动登录一遍 ⇒ 很烦。
 *
 * ② **资金页被「未开户」门禁拦住**
 *    `DepositScreen` / `WithdrawScreen` 有**页面级门禁**（`useRequireAccount`），
 *    而该账号的 `GET /account/status` 返回 `opened=false`
 *    （从没走过实名 + 绑卡流程）。
 *
 * ## 做法 —— 在 `index.html` 里注入一段内联脚本
 *
 * ⚠️ **为什么注入到 `index.html` 而不是 patch bundle**：
 *
 *   `src/api/client.ts` 在**模块加载时**就把 fetch 捕获成了常量：
 *   ```ts
 *   const nativeFetch = !IS_WEB ? fetch : (globalThis.fetch as typeof fetch);
 *   ```
 *   ⇒ 运行时再 patch `window.fetch` **无效**（模块已经求值完了）。
 *
 *   而 `index.html` 里的内联 `<script>` 在 bundle 的 `<script defer>` **之前**执行
 *   ⇒ 此时替换 `window.fetch` ⇒ client.ts 模块求值时拿到的就是被替换过的版本 ✓
 *
 * ## 注入内容
 *
 * - 替换 `window.fetch`：`/account/status` 一律返回「已开户」假数据；
 * - 首次进入页面时自动调 `/auth/login/password` 拿 token 写进 localStorage，
 *   然后 `location.reload()` 让 App 走正常的会话恢复流程。
 *
 * ## 用法
 *
 * ```powershell
 * npx expo export --platform web --output-dir .tmp-prod
 * node scripts/dev-local-login.cjs .tmp-prod
 * node scripts/serve.mjs .tmp-prod 11113
 * ```
 *
 * ⚠️ `expo export` 会重新生成 `index.html` ⇒ **每次 export 后都要重跑本脚本**。
 *
 * ## 撤销
 *
 * 重新 `expo export` 即可（`index.html` 被覆盖，注入自动消失）。
 */

// eslint-disable-next-line @typescript-eslint/no-var-requires
const fs = require('node:fs');
const path = require('node:path');

const OUT_DIR = process.argv[2] || '.tmp-prod';

/**
 * 本地测试账号 —— **必须通过环境变量传入，不写死**。
 *
 * ⚠️ 2026-11-29：账号密码曾被写死在本文件里，用户要求去掉
 *    ⇒ 现在**只读环境变量**，没有默认值。
 *
 * ```powershell
 * $env:HST_DEV_EMAIL = "xxx@qq.com"
 * $env:HST_DEV_PASSWORD = "xxxxxx"
 * ```
 */
const ACCOUNT = {
  email: process.env.HST_DEV_EMAIL || '',
  password: process.env.HST_DEV_PASSWORD || '',
};

if (!ACCOUNT.email || !ACCOUNT.password) {
  console.error('[dev-local-login] 请先设置 HST_DEV_EMAIL / HST_DEV_PASSWORD 环境变量');
  process.exit(1);
}

/** 已开户的假账户状态（只在浏览器内存里，不写后端） */
const MOCK_STATUS = {
  opened: true,
  openStep: 3,
  accountType: 'cn',
  accountNo: '88888888',
  realName: '本地调试',
  idCard: '110101199001011234',
  idFront: true,
  idBack: true,
  identitySubmitted: true,
  auditStatus: 'approved',
  auditStatusCode: 1,
  hasPassword: true,
  hasFundPassword: true,
  bankName: '中国银行',
  bankBranch: '香港分行',
  bankCard: '****8888',
  cards: [],
  usdtAddrs: [],
  tradePerms: { CN: 'on', HK: 'on', US: 'on' },
};

/**
 * ⚠️ **后端地址** —— 与 `src/api/config.ts` 的 `ACTIVE_ENV` 保持一致。
 *
 * ⚠️ **2026-11-28** —— 用户要求用「**第二套**」⇒ `api.hoor8.cn`。
 */
const API_BASE = 'https://api.hoor8.cn';

const indexPath = path.resolve(OUT_DIR, 'index.html');
if (!fs.existsSync(indexPath)) {
  console.error(`[dev-local-login] 找不到 ${indexPath}`);
  console.error('[dev-local-login] 请先跑 `npx expo export --platform web --output-dir .tmp-prod`');
  process.exit(1);
}

let html = fs.readFileSync(indexPath, 'utf8');

/** 幂等 —— 重复跑不会重复注入 */
if (html.includes('__HST_DEV_LOCAL_LOGIN__')) {
  console.log('[dev-local-login] 已经注入过了，跳过');
  process.exit(0);
}

/**
 * 注入脚本 —— 必须放在 bundle 的 `<script src=...>` **之前**。
 */
const inject = `
<script>
/* __HST_DEV_LOCAL_LOGIN__ —— 本地调试注入（可安全删除） */
(function () {
  var API = ${JSON.stringify(API_BASE)};
  var ACCOUNT = ${JSON.stringify(ACCOUNT)};
  var MOCK_STATUS = ${JSON.stringify(MOCK_STATUS)};

  /* ---------- ① 解除「未开户」门禁：拦下 /account/status ---------- */
  var __of = window.fetch.bind(window);
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.indexOf('/account/status') >= 0) {
      return Promise.resolve(
        new Response(JSON.stringify({ code: 0, message: 'success', data: MOCK_STATUS }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    }
    return __of(input, init);
  };

  /* ---------- ② 自动登录（每次页面加载都尝试一次） ---------- */
  function hasToken() {
    try { return !!(localStorage.getItem('hst.token') || ''); } catch (e) { return false; }
  }

  function writeSession(data) {
    try {
      localStorage.setItem('hst.token', data.accessToken || '');
      localStorage.setItem('hst.refreshToken', data.refreshToken || '');
      var raw = localStorage.getItem('hst.app');
      var st = raw ? JSON.parse(raw) : {};
      st.state = st.state || {};
      st.state.user = Object.assign({}, st.state.user, {
        logged: true,
        email: ACCOUNT.email,
      });
      localStorage.setItem('hst.app', JSON.stringify(st));
    } catch (e) { /* 忽略 */ }
  }

  /* 没有 token ⇒ 登录 + 刷新（让 App 走正常的会话恢复流程） */
  if (!hasToken()) {
    /* ⚠️ 必须用 __of，不能用裸 fetch —— 裸 fetch 就是被替换过的自己，会无限递归 */
    __of(API + '/auth/login/password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: ACCOUNT.email, password: ACCOUNT.password }),
    })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || !j.data || !j.data.accessToken) return;
        writeSession(j.data);
        location.reload();
      })
      .catch(function () { /* 忽略 */ });
  }
})();
</script>
`;

/** 插到第一个 `<script` 标签之前（bundle 是 body 末尾那个 `defer` 脚本） */
const idx = html.indexOf('<script');
if (idx < 0) {
  console.error('[dev-local-login] index.html 里找不到 <script> 标签');
  process.exit(1);
}
html = html.slice(0, idx) + inject.trim() + '\n' + html.slice(idx);

fs.writeFileSync(indexPath, html, 'utf8');
console.log(`[dev-local-login] 已注入自动登录 + 开户门禁绕过：${path.relative(process.cwd(), indexPath)}`);
console.log(`[dev-local-login] 测试账号：${ACCOUNT.email}`);
