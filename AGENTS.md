# 华盛通 RN · 协作规则（AGENTS.md）

本文件是本仓库的**长期协作约定**，供 Cursor / Claude Code 等 AI 助手在每次会话开始时读取。
内容全部来自用户明确提出的要求，**不得擅自放宽**。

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
