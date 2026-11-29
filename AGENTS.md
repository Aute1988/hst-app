# 华盛通 RN · 协作规则（AGENTS.md）

本文件是本仓库的**长期协作约定**，供 Cursor / Claude Code 等 AI 助手在每次会话开始时读取。
内容全部来自用户明确提出的要求，**不得擅自放宽**。

---

## 零、两套后端环境（「第一套」/「第二套」）

> 用户原话（2026-11-24）：「现在分2套，第一套接口地址是 `https://api.oqmpgz.cn`，
> 第二套接口地址是 `https://api.hoor8.cn`，写进去备忘录，以后我说第一套就是改第一套的，
> 第二套就是第二套的，**他们的区别只有接口地址的区别**。」

### 0.1 环境对照表

| 叫法 | 接口地址 | 当前是否生效 |
|---|---|---|
| **第一套** | `https://api.oqmpgz.cn` | ✅ **当前生效** |
| **第二套** | `https://api.hoor8.cn` | 备用（两套都要能用） |

### 0.2 关键约定

- 两套**只有接口地址不同**，**业务逻辑、页面、接口路径、参数完全一致**。
- 用户说「**切第一套**」/「**用第一套**」⇒ 把 `src/api/config.ts` 里的
  `API_BASE` / `SOCKET_HOST` / `APK_DOWNLOAD_URL` 改成 `api.oqmpgz.cn`。
- 用户说「**切第二套**」/「**用第二套**」⇒ 改成 `api.hoor8.cn`。
- ⭐ **切换只需改 `src/api/config.ts` 这一个文件**（3 个常量）——
  **不要**去动其它文件里的域名（其它地方没有硬编码域名）。
- 切换后要重新打包（IPA / APK）才能生效。

### 0.3 涉及改动的常量（`src/api/config.ts`）

```ts
export const API_ENVIRONMENTS = {
  primary:   { API_BASE: 'https://api.oqmpgz.cn', SOCKET_HOST: 'api.oqmpgz.cn', APK_DOWNLOAD_URL: 'https://api.oqmpgz.cn/app/hstapp.apk' },
  secondary: { API_BASE: 'https://api.hoor8.cn',  SOCKET_HOST: 'api.hoor8.cn',  APK_DOWNLOAD_URL: 'https://api.hoor8.cn/app/hstapp.apk'  },
} as const;
export const ACTIVE_ENV: ApiEnvKey = 'primary';   // ⭐ 切环境改这一行
```

⚠️ `SOCKET_HOST` 只写**域名不带协议**（`socket.ts` 按 scheme 推导 `wss://`）。

### 0.4 两套的实测差异（2026-11-24）

| 项 | 第一套 `api.oqmpgz.cn` | 第二套 `api.hoor8.cn` |
|---|---|---|
| `GET /index/config` | ✅ 200，`kfserver = "aaabbbccc"` | ✅ 200，**`kfserver` 为空** |
| `GET /app/info` | ✅ 200，`version 7.8.0` | ✅ 200，`version 7.8.0` |
| `GET /app/hstapp.apk` | ✅ 200，29,494,841 字节 | ❌ **404**（APK 还没传到第二套） |
| Socket 网关 `:2348` | ✅ 在线 | ✅ 在线 |

⚠️ **两套的 `updateUrl` 都是假域名** `https://cdn.hst.com/app/hst-7.8.0.apk`
   （DNS 能解析但连接超时）⇒ 前端用 `APK_DOWNLOAD_URL` 兜底。
   ⇒ **切到第二套时，打包好的 APK 要手动上传到第二套服务器**，否则 App 内「检查更新」下载会 404。

### 0.5 客服链接 —— **不在这两套的差异里**

客服链接（`kfserver`）走的是 `GET /index/config`，**从后台取**，前端**不写死**
（见 `src/api/appConfig.ts` / `src/utils/customerService.ts`）。
⇒ **切第一套 / 第二套时，客服链接不用改**（跟着各自后端返回的 `kfserver` 走）。

⚠️ 第二套目前 `kfserver` 是**空串** ⇒ 按「不兜底」规则，第二套的客服页会显示
   「客服链接未配置或暂不可用」⇒ **后端需要在第二套也配上 `kfserver`**。

---

## 〇·五、测试账号 —— ⚠️ 已移除（2026-11-29）

曾写过死测试账号 + 自动登录，
**用户于 2026-11-29 明确要求去掉** ⇒

- `src/config/testAccount.ts` **已删除**；
- `src/hooks/useSession.ts` 的**自动登录已移除**（token 缺失/失效 ⇒ 回到未登录态）；
- `src/screens/AuthScreen.tsx` 的**邮箱/密码预填已移除**。

⇒ 联调登录：**手工输入**账号密码。

---

## 〇·六、持仓分布 —— **一律用老后端数据，前端不计算**

> 用户原话（2026-11-29）：
> > 「持仓分布，就拿老后端数据，前端做什么计算呢，干嘛要计算呢？」
> > 「然后持仓分布这边，盈亏和盈亏率计算全都有问题，这部分改用老后端，不要动。」
> > 「单纯这个页面，别干到别的页面了」

### 规则

`src/screens/OpenScreen.tsx`（持仓分布）里，**市值 / 盈亏 / 盈亏率 / 当日盈亏**
**全部直接取老后端 `GET /fund/positions` 的字段**，前端**只做加法汇总**，
**不做任何价格/成本计算**：

| 展示项 | 数据来源 |
|---|---|
| 单条市值 | `positions[].marketValue` |
| 单条现价 | `positions[].currentPrice` |
| 单条盈亏 | `positions[].profit` |
| 单条盈亏率 | `positions[].profitPct` |
| 单条当日盈亏 | `positions[].todayProfit` |
| 汇总市值 | 该币种各条 `marketValue` 求和 |
| 汇总盈亏 | 该币种各条 `profit` 求和 |
| 汇总盈亏率 | 老后端 `summary.profitPct`（**百分比不可加**） |

### ⚠️ 已知后端缺陷（前端已绕开）

老后端 `summary.byCcy[].currency` 会把 **A 股仓位标成 `HKD`**
（实测 `000062` 深交所股票被标 `HKD`）
⇒ **不能按 `byCcy[].currency` 分组**，否则金额会串到「港股」组。
⇒ 一律**按持仓自身的市场（`h.mkt` ⇒ `h.cur`）分组**。

### ⚠️ 现价取值的坑

行情表里可能是**旧价**（实测 `000062` 行情表 `p=18.40`＝成本价，
而老后端 `currentPrice=16.73`）⇒ 现价**必须老后端优先**，
否则页面会出现「现价 = 成本价，但盈亏是负的」的自相矛盾。

---

## 一、打包 / 交付

### 1.1 压缩完成后不要解压验证

> 用户原话：「以后压缩完不要再解压验证了，浪费时间」

**打包 zip → 报告路径、大小、关键文件是否在包内 → 结束。**

❌ 禁止执行：
- 解压 zip 到临时目录
- 在解压目录里重跑 `npm install` / `tsc` / `expo export` / 构建
- 「为了保险起见」再跑一遍构建验证

✅ 允许执行（轻量、秒级）：
- `Get-Item xxx.zip` 查看文件大小与修改时间
- 用 `System.IO.Compression.ZipFile` **只读列举**条目，确认 `package.json` / `src/` / `node_modules/` 在包内
- 报告：文件路径、MB、条目数、关键文件是否齐全

### 1.2 依赖必须包含

用户要求打包时明确说过「需要包含依赖」⇒ zip 内必须带完整 `node_modules`（含 `package-lock.json`）。
排除项固定为：`.git`、`.expo`、`.tmp*`、日志、审计截图、`release/`。

### 1.3 Windows 环境注意

- PowerShell 里 `bash` / `7z` **不存在** ⇒ 用 `tar --format zip -cf`（bsdtar 3.8.9 自带 zip 支持）。
- `tar -xf`（解压）时**不要**加 `--format`（该选项在 `-x` 模式下非法）。
- `Start-Process -FilePath "npx"` 会报「无效的 Win32 应用程序」⇒ 改用
  `Start-Process cmd.exe -ArgumentList "/c","..." -WindowStyle Hidden`。

---

## 二、验证策略

### 2.1 默认只做「定点验证」，不做全量回归

> 用户原话：「做完之后不要做回归测试，太费时间了，单纯做一遍修改的定点验证就好了」

- ✅ 只验证**本次改动**涉及的页面 / 组件。
- ✅ 最小充分验证集：`tsc --noEmit` + `eslint`（改动文件）+ `expo export` 能过 + 1~2 张定点截图。
- ❌ 不跑 33 页 × 5 主题的全量审计，除非用户明确要求。
- ❌ 不做「顺手」的全站巡检。

### 2.2 截图 / 采样脚本用完即删

临时验证脚本（`scripts/_*.mjs`、`scripts/_*.cjs`、`scripts/_*.ps1`）与临时截图目录（`shots/`）
**用完立即删除**，不要留在仓库里。

---

## 三、效率要求

> 用户原话：「快速完成，不要做无畏的动作」「快速处理，有不懂的问我」

- 直接动手改，**不要**先写长篇方案再执行。
- 批量同类修改用脚本一次改完（如批量替换 40 处 `<View style={{ paddingTop: insets.top }}>`），
  不要一个文件一个文件手改。
- 只有在**真的存在两种以上互斥方案**、且选错代价明显时才提问；
  能从代码 / 原型推断出来的**不要问**，自己判断并推进。
- 遇到用户已反复催促的场景（如「快速完成」），优先交付结果，再补说明。

---

## 四、代码约定

### 4.1 安全区（edge-to-edge）—— 本项目最容易踩的坑

`app.json` 的 `targetSdkVersion: 36` ⇒ Android 16 **强制 edge-to-edge**，
RN 根视图铺满整屏，**状态栏区域在页面内部**。

✅ 正确写法：
- 二级页：`insets.top` 的**包裹层必须带背景色**，与该页头部一致
  （`<View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>` 包 `NavBar`）。
- 一级页（`Header`，渐变头部）：留白要加在**渐变容器内部**
  （`src/components/ui.tsx` 里 `{ paddingTop: insets.top + 6 }`），
  让 `--hd-bg` 渐变一路铺到屏幕顶边；**不要**在 `Header` 外面再包一层 `paddingTop`。
- 满幅页（`OpenAccountHero` 开户落地页）：渐变铺到顶边，内容用 `topInset` 整体下移。

❌ 错误写法：留白加在**无背景**的容器上 ⇒ 状态栏那一条露出页面底色 `colors.bg`（灰），
在页头下方形成一条**灰色断层**（用户反馈「顶部有一条跟其他不一样的配色」）。

原型依据：`20261102.html` L45 / L459 / L545 —— `.statusbar` 与 `.hd` 共用同一套渐变 + 网格纹理。

### 4.2 安卓阴影

`elevation` / legacy `shadow*` 在安卓会产生**黑色矩形阴影块**。
统一使用 `boxShadow`（或 `src/theme/shadows.ts` 的 `cardShadowCss` / `glowShadowCss`）。

### 4.3 JSX 注释

`{/** ... */}` 必须写成 `{/** ... */}` —— 结尾是 `*/}`，少一个 `}` 会报
`TS1005: '}' expected`。

### 4.4 原型为准

任何视觉细节**以 `20261102.html` 为准**（含 `样式/components.css` 行号注释）。
改动前先查原型，再改 RN 侧。
