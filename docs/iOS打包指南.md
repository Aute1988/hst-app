# iOS 真机测试打包指南（Windows → unsigned IPA → 自己签名）

> 目标：在**没有 Apple Developer 付费账号（$99/年）**、**没有 Mac** 的前提下，
> 产出一个能装到自己 iPhone 上的 iOS App。

---

## 一、整体思路

```
Windows 本地                云端 macOS                Windows 本地
┌──────────────┐          ┌─────────────────┐      ┌──────────────┐
│ git push     │  ──────► │ xcodebuild      │ ───► │ Sideloadly   │
│ 源码到 GitHub│          │ archive（免签）  │ IPA  │ 拖 IPA 签名装 │
└──────────────┘          │ → 打包 .ipa      │      └──────────────┘
                          └─────────────────┘
```

**为什么不能本地出包？**
`npx expo prebuild --platform ios` 在 Windows 上会被 Expo 主动拦截：

```
⚠️  Skipping generating the iOS native project files.
    Run npx expo prebuild again from macOS or Linux to generate the iOS project.
```

iOS 编译（Xcode）只能在 macOS 上跑，所以必须借云端 macOS。

**为什么不需要付费账号？**
构建时用 `CODE_SIGNING_ALLOWED=NO` 跳过签名，产出**未签名 IPA**，
签名留给你自己的工具做。

---

## 二、两条通道

| | GitHub Actions | Codemagic |
|---|---|---|
| 配置文件 | `.github/workflows/build-ios-unsigned.yml` | `codemagic.yaml` |
| 免费额度 | 公开仓库 macOS runner **完全免费**；私有仓库约 200 分钟/月 | 个人版 500 分钟/月（Mac mini M2） |
| 需要推 GitHub | ✅ | ✅ |
| 触发 | Actions 页面手动 / 打 tag | Codemagic 页面手动 |

**推荐：GitHub Actions + 私有仓库 + 一键脚本**（见下方「三、一键模式」）。
用**私有仓库**就不用担心源码公开，且 GitHub Free 的 $12 额度约合 **190 分钟 macOS**，
够打十几次包。

---

## 三、一键模式（推荐：打包完自动删仓库，代码不留存）

`scripts/ios-build-remote.mjs` 把整条链路串起来了：

```
创建私有仓库 → 推送 → 触发构建 → 轮询等待 → 下载 IPA → 删除仓库
```

### 3.1 准备 GitHub Token

到 [github.com/settings/tokens?type= fine-grained](https://github.com/settings/personal-access-tokens/new) 创建
**Fine-grained personal access token**，勾选权限：

| 权限 | 范围 | 用途 |
|---|---|---|
| **Contents** | Read and write | 推送代码 |
| **Actions** | Read and write | 触发 / 查询 workflow |
| **Administration** | Read and write | **删除仓库**（最后一步） |

> ⚠️ 「Administration」权限比较敏感，但它是**自动删仓库**的前提。
> 如果不想授予，可以改用 `--keep` 保留仓库，自己在网页上手动删。

### 3.2 执行

```powershell
$env:GITHUB_TOKEN = "github_pat_xxxxxxxxxxxx"

node scripts/ios-build-remote.mjs --repo hst-app
```

常用参数：

| 参数 | 说明 |
|---|---|
| `--repo <名字>` | 仓库名，默认 `hst-app` |
| `--keep` | **不删仓库**（保留源码，方便改代码后重新构建） |
| `--public` | 建公开仓库（默认**私有**） |

### 3.3 产物位置

```
release/ios-ipa/<scheme>-unsigned.ipa
```

### 3.4 关于「打完包马上删代码」

这是**完全可行**的，原理：

- GitHub 仓库删除后，**源码、workflow、artifact 一并消失**
  （官方文档：删除 workflow run 时其关联的 artifact 也会被删除；
  仓库删除同理，artifact 不可再访问）
- IPA 已经下载到本地 `release/ios-ipa/`，不依赖 GitHub
- 唯一残留：**GitHub 的活动日志会保留一条「仓库已删除」记录**，
  但**不包含源码内容**

> 建议：**第一次用 `--keep`**，确认能成功出包、能装到手机上之后，
> 后续再用默认的自动删除模式。这样出问题时还有仓库可以查日志。

---

## 四、手动模式（不用脚本）

> 适合「想保留仓库」或「想手动控制每一步」的场景。

### 第 1 步：把代码推到 GitHub 仓库

```bash
# 在项目根目录
git remote add origin https://github.com/<你的用户名>/hst-app.git
git add -A
git commit -m "feat: iOS unsigned IPA build pipeline"
git push -u origin master
```

> ⚠️ **建议用私有仓库**（建仓库时选 Private）。公开仓库 = 源码公开。
> 本项目当前不含密钥，但后续加签名证书时务必私有。

### 第 2 步：触发构建

**方式 A：Actions 页面手动触发**
1. 打开 GitHub 仓库 → 顶部 **Actions** 标签
2. 左侧选 **Build iOS Unsigned IPA**
3. 右侧 **Run workflow** → 确认 → 等 ~15-25 分钟

**方式 B：打 tag 自动触发**
```bash
git tag v1.0.0
git push origin v1.0.0
```

### 第 3 步：下载 IPA

构建成功后：
- Actions 运行页面底部 **Artifacts** → 下载 `hst-ios-unsigned-ipa`
- 解压得到 `app-unsigned.ipa`（或 `<scheme>-unsigned.ipa`）

### 第 4 步：删掉仓库（可选）

仓库 → **Settings** → 最下方 **Danger Zone** → **Delete this repository**。
删除后源码与 artifact 一并消失，IPA 已在本地不受影响。

### 第 5 步：签名并安装到 iPhone（Windows 上完成）

用 **Sideloadly**（免费，Windows 原生）：

1. 下载 https://sideloadly.io
2. iPhone 用数据线连电脑，**iTunes/Apple Devices 装好**并信任此电脑
3. Sideloadly 里拖入 `.ipa`
4. 填 Apple ID、密码 → Start
5. iPhone 首次需在 **设置 → 通用 → VPN与设备管理** 信任你的开发者证书

**免费账号的限制**：
- 证书 **7 天过期** → 到期重签一次即可
- 最多 3 个 App
- 只能装到自己注册的手机

> 有 Mac 的话也可用 **Apple Configurator 2**；或用 **iMazing**（付费，支持长期证书）。

---

## 五、本地 macOS 直接构建（有 Mac 时更方便）

```bash
bash scripts/build-ios-unsigned.sh
```

产物：`build/ios-ipa/<scheme>-unsigned.ipa`

脚本步骤与云端一致：prebuild → pod install → 探测 workspace/scheme → archive → 打包 IPA。

---

## 六、关键实现说明

### 5.1 Xcode 工程名是动态的

`expo prebuild` 生成的 iOS target 名 = `app.json` 的 `name` 经 `sanitizedName()` 处理：

```js
sanitizedName('华盛通')  // → 'app'   ← 中文被剥掉，只剩兜底值
sanitizedName('hst-app') // → 'hstapp'
```

所以脚本**绝不写死** scheme 名，而是运行时探测：

```bash
WORKSPACE="$(find ios -maxdepth 1 -name '*.xcworkspace' | head -n 1)"
SCHEME="$(basename "${WORKSPACE%.xcworkspace}")"
```

`scripts/ios-pick-scheme.mjs` 负责在 `xcodebuild -list -json` 结果里挑可用 scheme
（过滤 `Pods-*` / `*Tests`）。

### 5.2 `.xcworkspace` 是 `pod install` 之后才有的

`prebuild` 只产出 `.xcodeproj`；`.xcworkspace` 由 CocoaPods 生成。
**探测顺序必须是：prebuild → pod install → 探测 workspace**。
（这是最容易踩的坑：顺序反了一直找不到 workspace。）

### 5.3 跳过签名的三个参数

```bash
CODE_SIGNING_ALLOWED=NO \
CODE_SIGNING_REQUIRED=NO \
CODE_SIGN_IDENTITY=""
```

### 5.4 IPA 的标准结构

`.ipa` 本质是个 zip，内部结构必须是：

```
<Name>.ipa
└── Payload/
    └── <Name>.app/
```

### 5.5 Xcode 版本要求

Expo SDK 58 需要 **Xcode ≥ 26.4**（RN 0.88 / iOS 27）。

| runner | 默认 Xcode | 可用？ |
|---|---|---|
| `macos-15` | 16.4 | ❌ 需手动切版本 |
| `macos-26` | 26.6 | ✅ **本项目用这个** |
| `xcode-27` | 27.x | ✅ 预览版 |

workflow 里带了版本断言，不满足会直接失败并给出提示。

---

## 七、常见问题

### Q: 构建报 "Skipping generating the iOS native project files"

你**在 Windows 本地**跑了 prebuild。prebuild 必须在 macOS 上跑
（GitHub Actions / Codemagic / 有 Mac 的电脑）。

### Q: 找不到 `.xcworkspace`

`pod install` 没跑或失败了。检查 Actions 日志里 `安装 CocoaPods 依赖` 那一步。

### Q: `pod install` 超时 / CDN 拉取失败

在 workflow 里给 `pod install` 加 `--repo-update` 或配置 CDN 镜像。
CocoaPods 首次拉 spec repo 约 3-6 分钟。

### Q: 装到手机后闪退

- 证书过期 → 重新签一次
- 免费账号 7 天限制 → 重新签
- 用 Release 构建但 JS bundle 未打包 → 确认 `-configuration Release` 且没开
  `EXPO_USE_PRECOMMITTED_BUNDLE`

### Q: 启动图/图标显示异常

`assets/splash.png` 是 1284×2778 且带 alpha，iOS 上会被拉伸。
上架前建议重出一版匹配 iOS 比例的图（不影响功能测试）。

### Q: 源码公开有风险吗

公开仓库任何人可见。当前项目只有前端代码和演示数据，无密钥。
**后续加入签名证书（.p12/.mobileprovision）时务必改私有仓库**，
且这些文件已在 `.gitignore` 里。

---

## 八、相关文件

| 文件 | 作用 |
|---|---|
| `scripts/ios-build-remote.mjs` | **一键脚本**：建仓库 → 推送 → 构建 → 下载 → 删仓库 |
| `.github/workflows/build-ios-unsigned.yml` | GitHub Actions 云端构建定义 |
| `codemagic.yaml` | Codemagic 备选通道 |
| `scripts/build-ios-unsigned.sh` | 本地 macOS 构建脚本 |
| `scripts/ios-pick-scheme.mjs` | scheme 名探测（供上面三者共用） |
| `app.json` | `ios.bundleIdentifier` / `buildNumber` |
