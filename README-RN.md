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
│  │  └─ BottomTabBar.tsx   自绘底部导航（选中/未选中图标）
│  ├─ components/
│  │  ├─ ui.tsx              通用组件：卡片/标题栏/Tab/分段器/按钮/列表行/空状态
│  │  └─ market.tsx          行情组件：指数卡/行情行/滚动条/涨跌分布/板块/走势线
│  ├─ screens/               13 个页面
│  ├─ store/useAppStore.ts   全局状态（替代原型的全局 S + localStorage）
│  ├─ data/quotes.ts         行情演示数据与交易规则
│  ├─ types/market.ts        行情类型定义
│  ├─ utils/format.ts        金额/涨跌/百分比格式化
│  └─ icons/generated/       62 个自动转换的 SVG 图标组件
├─ scripts/
│  ├─ convert-svg-icons.mjs  SVG → RN 组件自动转换
│  └─ generate-assets.mjs    应用图标 / 启动图生成
├─ assets/                   icon / adaptive-icon / splash / favicon
├─ index.html                原演示原型（保留作参考）
├─ 组件/ 样式/ 图标/          原型资源（保留作参考）
└─ app.json  eas.json  package.json
```

---

## 快速开始

```bash
npm install

# 启动开发服务器（用 Expo Go 扫码，或按 a / i 打开模拟器）
npx expo start

# 生成原生工程并在本机编译运行
npx expo prebuild
npx expo run:android
npx expo run:ios        # 需要 macOS
```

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

已完成（骨架阶段）：

- [x] Expo + TypeScript 工程，Android / iOS 均打包通过
- [x] 5 套主题 + 涨跌配色 + 字号档位，持久化
- [x] 底部导航（5 Tab，第 3 个随开户状态切换「交易/资产」）
- [x] 市场页：指数卡、功能宫格、涨跌分布、行业板块、热门股、滚动行情条
- [x] 自选页：分组、排序、空状态、登录提示条
- [x] 交易页：币种切换、资产概览、快捷入口、持仓
- [x] 资讯页：市场头条、新闻列表、新股入口
- [x] 我的页：头部、宫格、主题色板、菜单
- [x] 个股/指数详情：价格区、走势图、K线、资金流向、成交统计、成分股
- [x] 下单面板：买卖、限价/市价、快捷数量、五档盘口
- [x] 新股中心：申购 / 我的、申购面板
- [x] 搜索、设置、账户中心、消息中心

待实现（按 PRD 分期）：

- [ ] 注册 / 登录弹层、开户四步流程
- [ ] 资金存入 / 提取 / 转换、费用明细
- [ ] 融资融券、战略配售、大宗交易、盘前盘后榜
- [ ] 资金流向、财报日历、横屏行情
- [ ] 在线客服、活动中心、帮助中心
