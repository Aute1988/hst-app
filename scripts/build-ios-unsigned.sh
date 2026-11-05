#!/usr/bin/env bash
#
# iOS unsigned IPA 构建脚本（在 macOS 上运行）
#
# 用途：从源码生成 **未签名** 的 .ipa，供你自己拿去签名（Apple Configurator /
# Sideloadly / iMazing 等）。不需要 Apple Developer 付费账号。
#
# 关键点：
#   1. `expo prebuild` 生成的 Xcode **target 名** = app.json 的 `name` 经
#      `sanitizedName()` 处理的结果；当前 name="华盛通" ⇒ 变成 "app"（中文被剥掉）。
#      所以这里**动态探测**，绝不写死。
#   2. `.xcworkspace` 是 **pod install 之后**才生成的（prebuild 只产 .xcodeproj），
#      因此探测顺序必须是：prebuild → pod install → 探测 workspace。
#   3. `CODE_SIGNING_ALLOWED=NO` 跳过签名 —— 产出未签名 .ipa。
#   4. 打包 .ipa 的标准结构：<Name>.ipa 里面放一个 Payload/ 目录，.app 在其中。
#
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

BUILD_DIR="${ROOT}/build"
OUT_DIR="${BUILD_DIR}/ios-ipa"
LOG_DIR="${BUILD_DIR}/logs"

echo "▶ [1/6] 安装依赖…"
npm ci

echo "▶ [2/6] 生成 iOS 原生工程（expo prebuild）…"
npx expo prebuild --platform ios --clean --no-install

echo "▶ [3/6] 安装 CocoaPods 依赖…"
# ⚠️ 必须先 pod install：.xcworkspace 是 CocoaPods 生成的
( cd ios && pod install )

echo "▶ [4/6] 探测 Xcode workspace 与 scheme…"
WORKSPACE="$(find ios -maxdepth 1 -name '*.xcworkspace' | head -n 1)"
if [ -z "$WORKSPACE" ]; then
  echo "❌ 找不到 .xcworkspace，请检查上面的 pod install 输出" >&2
  exit 1
fi

# scheme 通常与 xcodeproj target 同名；用 xcodebuild -list 兜底解析
SCHEME="$(basename "${WORKSPACE%.xcworkspace}")"
if ! xcodebuild -workspace "$WORKSPACE" -list -json >/dev/null 2>&1; then
  echo "❌ xcodebuild 无法读取 $WORKSPACE" >&2
  exit 1
fi

# 若同名 scheme 不存在，取第一个可用 scheme（过滤掉 Pods / Tests）
# 用独立文件避免 `$( )` 内的嵌套引号地狱
LIST_JSON="${LOG_DIR}/xcodebuild-list.json"
mkdir -p "$LOG_DIR"
xcodebuild -workspace "$WORKSPACE" -list -json > "$LIST_JSON" 2>/dev/null || true
FIRST="$(node "$ROOT/scripts/ios-pick-scheme.mjs" "$SCHEME" < "$LIST_JSON")"
if [ -n "$FIRST" ]; then
  SCHEME="$FIRST"
fi

echo "    workspace = $WORKSPACE"
echo "    scheme    = $SCHEME"

echo "▶ [5/6] xcodebuild archive（跳过签名）…"
mkdir -p "$LOG_DIR" "$OUT_DIR"
ARCHIVE_PATH="${BUILD_DIR}/${SCHEME}.xcarchive"

rm -rf "$ARCHIVE_PATH"

xcodebuild archive \
  -workspace "$WORKSPACE" \
  -scheme "$SCHEME" \
  -sdk iphoneos \
  -configuration Release \
  -archivePath "$ARCHIVE_PATH" \
  -derivedDataPath "${BUILD_DIR}/DerivedData" \
  CODE_SIGNING_ALLOWED=NO \
  CODE_SIGNING_REQUIRED=NO \
  CODE_SIGN_IDENTITY="" \
  | tee "${LOG_DIR}/xcodebuild.log"

echo "▶ [6/6] 打包 unsigned .ipa…"
APP_PATH="$(find "$ARCHIVE_PATH/Products/Applications" -maxdepth 1 -name '*.app' | head -n 1)"
if [ -z "$APP_PATH" ]; then
  echo "❌ archive 里找不到 .app" >&2
  exit 1
fi

STAGE="${BUILD_DIR}/Payload"
rm -rf "$STAGE"
mkdir -p "$STAGE"
cp -R "$APP_PATH" "${STAGE}/"

IPA_PATH="${OUT_DIR}/${SCHEME}-unsigned.ipa"
rm -f "$IPA_PATH"
( cd "$STAGE" && zip -qry "$IPA_PATH" . )

rm -rf "$STAGE"

echo ""
echo "✅ 完成：$IPA_PATH"
ls -lh "$IPA_PATH"
echo ""
echo "下一步：把该 .ipa 拿到 Windows 上用 Sideloadly 拖入安装（需免费 Apple 账号，7 天有效）。"
