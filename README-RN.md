# 华盛通 · React Native App

华盛通 H5 原型的 React Native 实现，同时打包 Android 与 iOS。

> 原型与需求来源：本仓库根目录的 `index.html`（演示原型）、`PRD-华盛通H5 (2).md`、
> `组件库.html` 与 `组件/`、`图标/`、`样式/` 资源目录。

---

## 技术栈

| 项 | 选型 | 版本 |
|---|---|---|
| 框架 | Expo (SDK 58) + expo prebuild | `~58.0.21` |
| UI 运行时 | React Native | `0.88.1` |
| React | React | `19.3.0` |
| 语言 | TypeScript (strict) | `~5.9.2` |
| 导航 | @react-navigation/native + native-stack | `^7.5.1` / `^7.21.0` |
| 图形 | react-native-svg | `15.16.0` |
| 状态 | zustand + persist | `^5.0.16` |
| 存储 | @react-native-async-storage/async-storage | `2.2.0` |
| 安全区 | react-native-safe-area-context | `~5.10.1` |
| 屏幕 | react-native-screens | `~4.30.0` |

---

## 目录结构

```
hst/
├─ App 入口
│  ├─ index.ts               registerRootComponent
│  └─ src/App.tsx            根组件（Provider 装配）
├─ src/
│  ├─ theme/
│  │  ├─ tokens.ts           设计令牌：5 套主题色板、间距、字号
│  │  └─ ThemeContext.tsx    主题 / 涨跌配色 / 字号档位 + AsyncStorage 持久化
│  ├─ navigation/
│  │  ├─ routes.ts           路由类型与 Tab 定义
│  │  ├─ RootNavigator.tsx   根栈 + 5 个主 Tab
│  │  ├─ featureRoutes.ts    功能名 → 路由的统一映射
│  │  └─ BottomTabBar.tsx   自绘底部导航（选中/未选中图标）
│  ├─ components/
│  │  ├─ ui.tsx              通用组件：卡片/标题栏/Tab/分段器/按钮/列表行/空状态
│  │  ├─ market.tsx          行情组件：指数卡/行情行/滚动条/涨跌分布/板块/走势线
│  │  ├─ hero.tsx            HeroGradient / GridTexture 渐变与网格纹理
│  │  ├─ flow.tsx            资金流向图（对应原型 `.flow`）
│  │  ├─ forms.tsx           表单控件（SegGroup / ChipGroup 等）
│  │  ├─ sheet.tsx           底部弹层 Sheet / SheetBody / SheetButton
│  │  ├─ StockPickerSheet.tsx  选择股票弹层
│  │  ├─ profileSheets.tsx   头像 / 昵称 / 密码 / 分享 弹层
│  │  └─ toast.tsx           全局轻量 Toast
│  ├─ screens/               47 个页面（1:1 对应 `组件/` 下 84 个原型）
│  ├─ store/useAppStore.ts   全局状态（替代原型的全局 S + localStorage）
│  ├─ data/
│  │  ├─ quotes.ts           行情演示数据与交易规则
│  │  ├─ funds.ts            资金 / 费率 / 活动演示数据
│  │  ├─ earnings.ts         财报日历数据
│  │  └─ marketExtra.ts      扩展行情数据
│  ├─ types/market.ts        行情类型定义
│  ├─ utils/format.ts        金额/涨跌/百分比/成交量格式化
│  └─ icons/generated/       62 个自动转换的 SVG 图标组件
├─ scripts/
│  ├─ convert-svg-icons.mjs  SVG → RN 组件自动转换
│  ├─ generate-assets.mjs    应用图标 / 启动图生成
│  └─ cleanup-unused.mjs     未使用文件清理
├─ assets/                   icon / adaptive-icon / splash / favicon
├─ .github/workflows/ci.yml  Lint + TypeScript + 双端导出校验
├─ index.html                原演示原型（保留作参考）
├─ 组件/ 样式/ 图标/          原型资源（保留作参考）
└─ app.json  eas.json  package.json
```

---

## 快速开始

> 📖 完整的本地运行 / 打包说明见 **[docs/本地运行指南.md](docs/本地运行指南.md)**

```bash
npm ci

# 启动开发服务器（用 Expo Go 扫码，或按 a / i 打开模拟器）
npx expo start

# 生成原生工程并在本机编译运行
npx expo prebuild
npx expo run:android
npx expo run:ios        # 需要 macOS
```

### 三种运行方式

| 方式 | 命令 | 适用场景 |
|---|---|---|
| **Expo Go 扫码** | `npx expo start` | 最快，手机直接看效果（零原生环境） |
| **Web 预览** | `npx expo start --web` | 快速核对布局与文案 |
| **本机编译** | `npx expo prebuild && npx expo run:android` | 真机调试 / 出 APK、IPA |

### 云端打包（EAS）

```bash
npm install -g eas-cli
eas login
eas build --platform android --profile preview   # APK
eas build --platform ios --profile preview       # IPA
```

---

## 打包发布产物

```bash
npm run package          # 生成 release/*.zip
npm run package:verify   # 校验产物完整性
```

生成三个压缩包到 `release/`：

| 包 | 大小 | 内容 | 用途 |
|---|---|---|---|
| `hst-app-full-<日期>.zip` | ~163 MB | 源码 **+ node_modules**，解压即用 | 直接交付、拷贝运行 |
| `hst-app-source-<日期>.zip` | ~1.3 MB | 源码（不含依赖） | 跨平台、CI |
| `hst-app-bundle-<日期>.zip` | ~2.5 MB | 生产 JS bundle（Android + iOS） | 静态托管 / Expo Updates |

完整包已实测验证：解压后**不装任何依赖**，直接 `npx expo start` 可运行，
`tsc --noEmit` 通过，双端 bundle 编译通过，且产物 hash 与原项目完全一致。

> ⚠️ 完整包内的 `node_modules` 是 **Windows 版**（含平台相关原生二进制）。
> 换到 macOS / Linux 请用源码包 + `npm ci`。

---

## 图标自动化

原型的 62 个 SVG 图标通过脚本批量转换为 `react-native-svg` 组件：

```bash
npm run icons
```

转换脚本处理了以下 SVG 特性：

- `<style>` 内联 CSS 类（`.a1` / `.a2` / `.w` / `.ring` / `.s` / `.sw` / `.sa1` / `.sa2`）
- `currentColor` 继承 → 映射为 RN-SVG 根节点 `color` 属性
- `transform`：`rotate(a cx cy)` → `translate / rotate / translate` 组合
- `clipPath` / `radialGradient` / `linearGradient` + `<stop>`
- `<text>` / `<tspan>`
- 同名图标自动加目录前缀消歧（如 `Func客服` / `Common客服`）

---

## 主题系统

5 套主题对应原型的 `data-theme`：

| key | 名称 | 强调色 |
|---|---|---|
| `white` | 纯白 | `#1F2633` |
| `gray` | 浅灰 | `#3E4757` |
| `gold` | 鎏金 | `#C08A2A` |
| `dark` | 暗夜 | `#D4AF5F` |
| `platinum` | 白金 | `#9C7F4E` |

涨跌色为全局固定色（涨 `#F4511E` / 跌 `#0B7A4B`），可在设置中对调，
不随主题变化。字号支持 小 / 标准 / 大 三档。所有偏好在 `AsyncStorage`
中持久化，重启后自动恢复。

---

## 打包发布

### 前置条件

| 平台 | 要求 |
|---|---|
| Android | Android Studio + SDK（API 36）+ JDK 17；`ANDROID_HOME` 已配置 |
| iOS | **macOS** + Xcode 16 + CocoaPods；Windows 无法产出 iOS 包 |

### 本机打包

```bash
# Android APK（需先安装 Android SDK）
npx expo prebuild --platform android
cd android && ./gradlew assembleRelease

# iOS（仅 macOS）
npx expo prebuild --platform ios
cd ios && pod install && xcodebuild -workspace ...
```

### 云端打包（EAS）

无需本地原生环境，Android 与 iOS 均可在云端出包：

```bash
npm install -g eas-cli
eas login
eas build --platform android --profile preview   # APK
eas build --platform ios --profile preview       # IPA
eas build --platform all --profile production    # 正式包
```

`eas.json` 已配置三个 profile：

- `development` —— 开发客户端，Android 出 APK、iOS 出模拟器包
- `preview` —— 内部分发，Android APK / iOS 真机 IPA
- `production` —— 正式发布，Android AAB / iOS IPA，自动递增版本号

---

## 演示数据说明

当前所有行情、持仓、资金、订单、费率均为**演示数据**（见 `src/data/quotes.ts`
及各 Screen 内的常量），与原型保持一致。接入真实后端时：

1. 用 WebSocket 行情服务替换 `src/data/quotes.ts`
2. 用真实接口替换 `useAppStore` 中的写操作
3. 按 PRD「上线前检查清单」替换费率、收款账号、SWIFT、USDT 地址
4. 服务端强制校验：指数不可交易、两融仅 A股、新股仅 A股/港股、
   港股美股仅市价单

---

## 当前进度

原型 `组件/` 目录下 **84 个 HTML 组件/页面** 已全部 1:1 复刻为 React Native 页面，
覆盖 47 个 Screen：

- [x] Expo + TypeScript 工程，Android / iOS 均打包通过
- [x] 5 套主题 + 涨跌配色 + 字号档位，持久化
- [x] 底部导航（5 Tab，第 3 个随开户状态切换「交易/资产」）
- [x] 启动页（`SplashScreen`）
- [x] 市场页：指数卡、功能宫格、涨跌分布、行业板块、热门股、滚动行情条、港股 IPO 卡
- [x] 自选页：分组、排序、空状态、登录提示条、工具栏
- [x] 交易页：币种切换、资产概览、快捷入口、持仓、当日订单
- [x] 资讯页：市场头条、新闻列表、新股入口、财报前瞻卡
- [x] 我的页：头部、运营轮播、8 宫格、主题色板、菜单列表
- [x] 个股/指数详情：价格区、走势图、K线周期切换、资金流向、成交统计、成分股、底部操作栏
- [x] 下单面板：买卖、限价/市价、快捷数量、十档盘口、选择股票弹层
- [x] 新股中心：申购 / 我的、申购面板
- [x] 搜索页、设置页、账户中心、消息中心、帮助中心、活动中心、在线客服
- [x] 登录 / 注册弹层（密码登录、验证码登录、注册）
- [x] 开户落地页 + 开户四步流程（实名认证 / 银行卡绑定 / 风险测评 / 完成）
- [x] 资金类：我的资金、资金存入、资金提取、资金转换、费用明细
- [x] 交易类：我的订单、交易大厅、融资融券、战略配售、大宗交易、盘前盘后榜、资金流向
- [x] 其他：关于页、横屏行情、Toast 提示、设置头像 / 昵称 / 密码 / 分享弹层

### 质量校验

```bash
npx tsc --noEmit                                     # 0 错误
npx eslint . --ext .ts,.tsx                          # 0 错误 0 警告
npx expo export --platform android --platform ios     # 双端 Bundle 编译通过
```

CI 配置见 `.github/workflows/ci.yml`，提交时自动执行上述三项校验。

### 接入真实后端时需替换

1. 用 WebSocket 行情服务替换 `src/data/quotes.ts`
2. 用真实接口替换 `useAppStore` 中的写操作
3. 按 PRD「上线前检查清单」替换费率、收款账号、SWIFT、USDT 地址
4. 服务端强制校验：指数不可交易、两融仅 A股、新股仅 A股/港股、
   港股美股仅市价单
