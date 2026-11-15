#!/bin/bash
# 服务器端产物体检：APK 完整性（逐条目 CRC）+ zip 中文名编码 + 可选自动修复
#
# 用法：
#   bash scripts/verify-apk-on-server.sh              # 只校验
#   bash scripts/verify-apk-on-server.sh --fix        # 校验失败时用 download/ 的完好副本覆盖
#
# ⚠️ 2026-11-15 实测事故背景：
#   1) APK 的 libnative-filters.so 内容被破坏但 ZIP 头 CRC 没更新
#      ⇒ Android 校验 v2 签名失败 ⇒ 安装器报「没有证书」
#   2) bsdtar 默认用 GBK 存 zip 中文文件名且不置 UTF-8 标志位
#      ⇒ Linux/macOS/Python 解压出来全是乱码
#   本脚本一次检出这两类问题。
set -uo pipefail

PUB=/www/wwwroot/159.75.129.77_88/public
GOOD=$PUB/download/hst-app-20261115.apk
APK_TARGETS=(
  "$PUB/app/hstapp.apk"
  "$PUB/download/hst-app-20261115.apk"
)

CHECK_PY=/tmp/hst_apk_crc.py
cat > "$CHECK_PY" <<'PY'
import sys, zipfile, zlib
p = sys.argv[1]
z = zipfile.ZipFile(p)
bad = []
for i in z.infolist():
    if i.is_dir():
        continue
    try:
        d = z.read(i.filename)
    except Exception:
        bad.append(i.filename)
        continue
    if (zlib.crc32(d) & 0xffffffff) != i.CRC:
        bad.append(i.filename)
if bad:
    print("  FAIL", p.split('/')[-1], "损坏条目:", bad[:5])
    sys.exit(1)
print("  OK  ", p.split('/')[-1], "CRC 全部一致")
PY

ZIP_PY=/tmp/hst_zip_chk.py
cat > "$ZIP_PY" <<'PY'
import sys, zipfile, zlib
p = sys.argv[1]
try:
    z = zipfile.ZipFile(p)
except Exception as e:
    print("  FAIL", p.split('/')[-1], "无法打开:", e)
    sys.exit(1)
bad, cn, cn_utf8, n = [], 0, 0, 0
for i in z.infolist():
    if i.is_dir():
        continue
    n += 1
    try:
        d = z.read(i.filename)
    except Exception:
        bad.append(i.filename)
        continue
    if (zlib.crc32(d) & 0xffffffff) != i.CRC:
        bad.append(i.filename)
    raw = i.filename.encode('utf-8') if (i.flag_bits & 0x800) else i.filename.encode('cp437', 'replace')
    if any(b > 0x7f for b in raw):
        cn += 1
        if i.flag_bits & 0x800:
            cn_utf8 += 1
if bad:
    print("  FAIL", p.split('/')[-1], "文件数=%d 损坏=%d" % (n, len(bad)))
    for f in bad[:8]:
        print("      -", f)
    sys.exit(1)
if cn != cn_utf8:
    print("  FAIL", p.split('/')[-1], "中文名 %d/%d 缺 UTF-8 标志位（解压会乱码）" % (cn_utf8, cn))
    sys.exit(1)
print("  OK  ", p.split('/')[-1], "文件数=%d CRC全对 | 中文名 %d/%d 带UTF8标志" % (n, cn_utf8, cn))
PY

FIX=0
[ "${1:-}" = "--fix" ] && FIX=1

echo "=== APK 完整性（逐条目 CRC）==="
BROKEN=()
for f in "${APK_TARGETS[@]}"; do
  [ -f "$f" ] || { echo "  跳过（不存在）: $f"; continue; }
  if python3 "$CHECK_PY" "$f"; then
    :
  else
    BROKEN+=("$f")
  fi
done

echo
echo "=== ZIP 完整性 + 中文名编码 ==="
ZIP_BAD=0
for f in "$PUB"/download/*.zip; do
  [ -f "$f" ] || continue
  python3 "$ZIP_PY" "$f" || ZIP_BAD=1
done

if [ ${#BROKEN[@]} -eq 0 ] && [ "$ZIP_BAD" = "0" ]; then
  echo
  echo "=== 全部产物正常 ==="
  exit 0
fi

echo
if [ ${#BROKEN[@]} -gt 0 ]; then
  echo "发现损坏的 APK: ${BROKEN[*]}"
  if [ "$FIX" = "1" ] && [ -f "$GOOD" ]; then
    echo "=== 用完好副本修复 ==="
    for f in "${BROKEN[@]}"; do
      cp -f "$GOOD" "$f"
      chown www:www "$f"
      chmod 644 "$f"
      echo "  已修复: $f"
    done
    echo "=== 修复后复检 ==="
    bash "$0"
  else
    echo "（加 --fix 参数可自动用 $GOOD 覆盖修复）"
  fi
fi
exit 1
