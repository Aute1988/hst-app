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

# 让 .app 目录名与 CFBundleExecutable 保持一致（部分签名工具要求）
APP_DIR="$(find "$STAGE" -maxdepth 1 -name '*.app' | head -n 1)"
EXEC="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "${APP_DIR}/Info.plist" 2>/dev/null || true)"
if [ -n "$EXEC" ] && [ "$(basename "$APP_DIR")" != "$EXEC.app" ]; then
  mv "$APP_DIR" "${STAGE}/${EXEC}.app"
  echo "    重命名 .app → ${EXEC}.app"
fi

IPA_PATH="${OUT_DIR}/${SCHEME}-unsigned.ipa"
rm -f "$IPA_PATH"
# ⚠️ 必须在 **Payload 的父目录** 打包，IPA 里才会出现正确的 `Payload/xxx.app` 层。
#    在 Payload 内部执行 `zip .` 会产出 `./Info.plist` 这种路径，签名工具会报
#    「IPA 应用信息解析失败」。
#    -y：保留符号链接本身（framework 里的软链不能展开成实体文件）
#    -X：排除 macOS 扩展属性 / __MACOSX 资源叉
( cd "$BUILD_DIR" && zip -qryX "$IPA_PATH" "Payload" )

rm -rf "$STAGE"

echo ""
echo "✅ 完成：$IPA_PATH"
ls -lh "$IPA_PATH"

# ⚠️ 自检：IPA 结构必须能被签名工具解析
echo ""
echo "▶ 自检 IPA 结构…"
FIRST_APP="$(unzip -Z1 "$IPA_PATH" | grep -E '^Payload/[^/]+\.app/Info\.plist$' | head -n 1 || true)"
if [ -z "$FIRST_APP" ]; then
  echo "❌ IPA 里找不到 Payload/*.app/Info.plist —— 签名工具会解析失败" >&2
  echo "   实际条目（前 20 条）：" >&2
  unzip -Z1 "$IPA_PATH" | head -n 20 >&2
  exit 1
fi
if unzip -Z1 "$IPA_PATH" | grep -q '^__MACOSX/'; then
  echo "❌ IPA 里混入了 __MACOSX 条目，请加 zip -X" >&2
  exit 1
fi
echo "   ✅ 结构正常：$FIRST_APP"
echo "   条目总数：$(unzip -Z1 "$IPA_PATH" | wc -l | tr -d ' ')"

# 主可执行文件与架构校验
APP_DIR="$(unzip -Z1 "$IPA_PATH" | grep -oE '^Payload/[^/]+\.app' | head -n 1)"
EXEC="$(unzip -p "$IPA_PATH" "${APP_DIR}/Info.plist" | python3 -c 'import sys,plistlib; print(plistlib.load(sys.stdin.buffer).get("CFBundleExecutable",""))' 2>/dev/null || true)"
if [ -n "$EXEC" ]; then
  unzip -p "$IPA_PATH" "${APP_DIR}/${EXEC}" > /tmp/hst-appbin 2>/dev/null || true
  if ! file /tmp/hst-appbin | grep -qi 'mach-o'; then
    echo "❌ ${APP_DIR}/${EXEC} 不是有效的 Mach-O 可执行文件" >&2
    exit 1
  fi
  echo "   可执行文件：${APP_DIR}/${EXEC}"
  echo "   架构：$(file /tmp/hst-appbin | grep -o 'arm64' | head -n 1 || echo '未知')"
fi
echo ""
echo "下一步：把该 .ipa 拿到 Windows 上用 Sideloadly 拖入安装（需免费 Apple 账号，7 天有效）。"
